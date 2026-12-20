import { GoogleGenAI } from '@google/genai';
import { v2 as cloudinary } from 'cloudinary';
import type {
  ConnectionTestResultDTO,
  DiagnosticProviderType,
  OcrLanguage,
  UpdateSettingsInput,
  WorkspaceSettingsDTO,
} from '@documind/shared';
import { unifiedConfig } from '../../core/config/unifiedConfig.js';
import { DrizzleSettingsRepository, type ISettingsRepository } from './settings.repository.js';

const DEFAULT_CHUNK_SIZE = 600;
const DEFAULT_CHUNK_OVERLAP = 100;
const DEFAULT_OCR_LANGUAGE: OcrLanguage = 'eng';
const PROBE_TIMEOUT_MS = 5000;

export interface ConnectionProbeAdapters {
  probeOllama?: () => Promise<void>;
  probeGemini?: () => Promise<void>;
  probeCloudinary?: () => Promise<void>;
}

async function defaultProbeOllama(): Promise<void> {
  const baseUrl = unifiedConfig.ai.ollamaBaseUrl.replace(/\/+$/, '');
  const response = await fetch(`${baseUrl}/api/tags`, {
    method: 'GET',
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Ollama returned HTTP ${response.status}`);
  }
}

async function defaultProbeGemini(): Promise<void> {
  const apiKey = unifiedConfig.ai.geminiApiKey;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  const client = new GoogleGenAI({ apiKey });
  await Promise.race([
    client.models.get({ model: unifiedConfig.ai.geminiLlmModel }),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Gemini connection probe timed out')), PROBE_TIMEOUT_MS);
    }),
  ]);
}

async function defaultProbeCloudinary(): Promise<void> {
  if (
    !unifiedConfig.cloudinary.cloudName ||
    !unifiedConfig.cloudinary.apiKey ||
    !unifiedConfig.cloudinary.apiSecret
  ) {
    throw new Error('Cloudinary credentials are not configured');
  }
  await Promise.race([
    cloudinary.api.ping(),
    new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error('Cloudinary connection probe timed out')),
        PROBE_TIMEOUT_MS
      );
    }),
  ]);
}

function sanitizeProbeError(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'Connection probe failed';
  }
  const msg = err.message.split('\n')[0].trim();
  if (/api[_-]?key|secret|password|token/i.test(msg)) {
    return 'Authentication or credential configuration error';
  }
  return msg.slice(0, 180) || 'Connection probe failed';
}

/**
 * Manages per-user workspace settings and live connection probes.
 */
export class SettingsService {
  private readonly repository: ISettingsRepository;
  private readonly probes: Required<ConnectionProbeAdapters>;

  constructor(
    repository: ISettingsRepository = new DrizzleSettingsRepository(),
    probes: ConnectionProbeAdapters = {}
  ) {
    this.repository = repository;
    this.probes = {
      probeOllama: probes.probeOllama ?? defaultProbeOllama,
      probeGemini: probes.probeGemini ?? defaultProbeGemini,
      probeCloudinary: probes.probeCloudinary ?? defaultProbeCloudinary,
    };
  }

  async getForUser(userId: string): Promise<WorkspaceSettingsDTO> {
    const stored = await this.repository.findByUserId(userId);
    if (!stored) {
      return {
        userId,
        activeAiProvider: unifiedConfig.ai.defaultProvider,
        chunkSize: DEFAULT_CHUNK_SIZE,
        chunkOverlap: DEFAULT_CHUNK_OVERLAP,
        ocrLanguage: DEFAULT_OCR_LANGUAGE,
        updatedAt: new Date(0).toISOString(),
      };
    }

    return {
      userId: stored.userId,
      activeAiProvider: stored.activeAiProvider,
      chunkSize: stored.chunkSize,
      chunkOverlap: stored.chunkOverlap,
      ocrLanguage: stored.ocrLanguage,
      updatedAt: stored.updatedAt.toISOString(),
    };
  }

  async updateForUser(userId: string, input: UpdateSettingsInput): Promise<WorkspaceSettingsDTO> {
    const updated = await this.repository.upsertForUser(userId, input);
    return {
      userId: updated.userId,
      activeAiProvider: updated.activeAiProvider,
      chunkSize: updated.chunkSize,
      chunkOverlap: updated.chunkOverlap,
      ocrLanguage: updated.ocrLanguage,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async testConnection(provider: DiagnosticProviderType): Promise<ConnectionTestResultDTO> {
    const start = Date.now();
    const model =
      provider === 'ollama'
        ? unifiedConfig.ai.ollamaLlmModel
        : provider === 'gemini'
          ? unifiedConfig.ai.geminiLlmModel
          : undefined;

    try {
      if (provider === 'ollama') {
        await this.probes.probeOllama();
      } else if (provider === 'gemini') {
        await this.probes.probeGemini();
      } else {
        await this.probes.probeCloudinary();
      }

      return {
        provider,
        status: 'connected',
        latencyMs: Math.max(0, Date.now() - start),
        ...(model ? { model } : {}),
      };
    } catch (error) {
      return {
        provider,
        status: 'error',
        latencyMs: Math.max(0, Date.now() - start),
        ...(model ? { model } : {}),
        message: sanitizeProbeError(error),
      };
    }
  }
}
