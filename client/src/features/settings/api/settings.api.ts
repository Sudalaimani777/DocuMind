import type {
  ApiResponse,
  ConnectionTestResultDTO,
  DiagnosticProviderType,
  HealthDiagnosticsDTO,
  UpdateSettingsInput,
  WorkspaceSettingsDTO,
} from '@documind/shared';
import axios from 'axios';
import { apiClient } from '../../../core/api/client';

export async function fetchSettings(): Promise<WorkspaceSettingsDTO> {
  const { data } = await apiClient.get<ApiResponse<WorkspaceSettingsDTO>>('/settings');
  return data.data;
}

export async function updateSettings(
  payload: UpdateSettingsInput
): Promise<WorkspaceSettingsDTO> {
  const { data } = await apiClient.put<ApiResponse<WorkspaceSettingsDTO>>('/settings', payload);
  return data.data;
}

export async function testProviderConnection(
  provider: DiagnosticProviderType
): Promise<ConnectionTestResultDTO> {
  const { data } = await apiClient.post<ApiResponse<ConnectionTestResultDTO>>(
    '/settings/test-connection',
    { provider }
  );
  return data.data;
}

export async function fetchSystemHealth(): Promise<HealthDiagnosticsDTO> {
  const apiUrl = import.meta.env.VITE_API_URL || '/api/v1';
  const healthUrl = apiUrl.replace(/\/api\/v1\/?$/, '') + '/api/health';
  const response = await axios.get<HealthDiagnosticsDTO>(healthUrl, {
    validateStatus: () => true,
  });
  return response.data;
}
