import type { SignupInput, SigninInput, UpdateProfileInput, UserDTO } from '@documind/shared';
import { ConflictError, UnauthorizedError } from '../../core/errors/AppError.js';
import { comparePassword, hashPassword } from '../../core/utils/password.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../core/utils/jwt.js';
import { cloudinaryService, type CloudinaryService } from '../storage/cloudinary.service.js';
import type { IUserRepository, UserRecord } from './user.repository.js';

// Constant 10-round bcrypt hash used to neutralize timing-based user enumeration attacks
const DUMMY_BCRYPT_HASH = '$2b$10$3euPcmQFCiblsZeEu5s7p.eT7mQ4K1d1/2x1mB2J8XWJzM5F5yBGy';

export interface AuthSessionResult {
  user: UserDTO;
  accessToken: string;
  refreshToken: string;
}

function toUserDTO(record: UserRecord): UserDTO {
  return {
    id: record.id,
    name: record.name,
    organization: record.organization,
    email: record.email,
    avatarUrl: record.avatarUrl ?? null,
    coverUrl: record.coverUrl ?? null,
    createdAt: record.createdAt,
  };
}

function issueSession(record: UserRecord): AuthSessionResult {
  const user = toUserDTO(record);
  const accessToken = signAccessToken({
    id: user.id,
    name: user.name,
    organization: user.organization,
    email: user.email,
  });
  const refreshToken = signRefreshToken(user.id, record.tokenVersion);
  return { user, accessToken, refreshToken };
}

/**
 * Domain service for user registration, credential verification, and session refresh.
 */
export class AuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly storage: Pick<CloudinaryService, 'uploadImage' | 'deleteImage'> = cloudinaryService
  ) {}

  async signup(input: SignupInput): Promise<AuthSessionResult> {
    const existing = await this.userRepository.findByEmail(input.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const created = await this.userRepository.create({
      name: input.name,
      organization: input.organization,
      email: input.email,
      passwordHash,
    });

    return issueSession(created);
  }

  async signin(input: SigninInput): Promise<AuthSessionResult> {
    const user = await this.userRepository.findByEmail(input.email);
    if (!user) {
      await comparePassword(input.password, DUMMY_BCRYPT_HASH);
      throw new UnauthorizedError('Invalid email or password.');
    }

    const valid = await comparePassword(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    return issueSession(user);
  }

  async getCurrentUser(userId: string): Promise<UserDTO> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User session is no longer valid.');
    }

    return toUserDTO(user);
  }

  async refreshSession(refreshToken: string): Promise<AuthSessionResult> {
    const payload = verifyRefreshToken(refreshToken);
    const user = await this.userRepository.findById(payload.sub);
    if (!user || user.tokenVersion !== payload.tokenVersion) {
      throw new UnauthorizedError('Invalid or expired refresh token.');
    }

    return issueSession(user);
  }

  async revokeSession(userId: string): Promise<void> {
    await this.userRepository.incrementTokenVersion(userId);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<UserDTO> {
    const existing = await this.userRepository.findById(userId);
    if (!existing) {
      throw new UnauthorizedError('User session is no longer valid.');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    if (normalizedEmail !== existing.email) {
      const conflict = await this.userRepository.findByEmail(normalizedEmail);
      if (conflict && conflict.id !== userId) {
        throw new ConflictError('An account with this email already exists.');
      }
    }

    if (!this.userRepository.updateProfile) {
      throw new Error('User repository does not support profile updates.');
    }

    const updated = await this.userRepository.updateProfile(userId, {
      name: input.name,
      organization: input.organization,
      email: normalizedEmail,
    });

    return toUserDTO(updated);
  }

  async updateProfileMedia(
    userId: string,
    files: { avatarBuffer?: Buffer; coverBuffer?: Buffer }
  ): Promise<UserDTO> {
    const existing = await this.userRepository.findById(userId);
    if (!existing) {
      throw new UnauthorizedError('User session is no longer valid.');
    }
    if (!this.userRepository.updateProfileMedia) {
      throw new Error('User repository does not support profile media updates.');
    }

    const updates: { avatarUrl?: string; coverUrl?: string } = {};
    if (files.avatarBuffer) {
      const uploaded = await this.storage.uploadImage(files.avatarBuffer, `${userId}-avatar`);
      updates.avatarUrl = uploaded.secureUrl;
    }
    if (files.coverBuffer) {
      const uploaded = await this.storage.uploadImage(files.coverBuffer, `${userId}-cover`);
      updates.coverUrl = uploaded.secureUrl;
    }

    const updated = await this.userRepository.updateProfileMedia(userId, updates);
    return toUserDTO(updated);
  }

  async deleteProfile(userId: string): Promise<void> {
    const existing = await this.userRepository.findById(userId);
    if (!existing) {
      throw new UnauthorizedError('User session is no longer valid.');
    }
    if (!this.userRepository.deleteById) {
      throw new Error('User repository does not support profile deletion.');
    }
    await this.userRepository.deleteById(userId);
    await Promise.allSettled([
      this.storage.deleteImage(`documind/profiles/${userId}-avatar`),
      this.storage.deleteImage(`documind/profiles/${userId}-cover`),
    ]);
  }
}
