import type {
  ApiResponse,
  SigninInput,
  SignupInput,
  UpdateProfileInput,
  UserDTO,
} from '@documind/shared';
import { apiClient } from '../../../core/api/client';

export async function signIn(payload: SigninInput): Promise<UserDTO> {
  const response = await apiClient.post<ApiResponse<{ user: UserDTO }>>(
    '/auth/signin',
    payload
  );
  return response.data.data.user;
}

export async function signUp(payload: SignupInput): Promise<UserDTO> {
  const response = await apiClient.post<ApiResponse<{ user: UserDTO }>>(
    '/auth/signup',
    payload
  );
  return response.data.data.user;
}

export async function signOut(): Promise<void> {
  await apiClient.post('/auth/signout');
}

export async function getCurrentUser(): Promise<UserDTO> {
  const response = await apiClient.get<ApiResponse<{ user: UserDTO }>>('/auth/me');
  return response.data.data.user;
}

export async function updateProfile(payload: UpdateProfileInput): Promise<UserDTO> {
  const response = await apiClient.patch<ApiResponse<{ user: UserDTO }>>(
    '/auth/me',
    payload
  );
  return response.data.data.user;
}

export async function deleteProfile(): Promise<void> {
  await apiClient.delete('/auth/me');
}

export async function uploadProfileMedia(files: {
  avatar?: File;
  cover?: File;
}): Promise<UserDTO> {
  const formData = new FormData();
  if (files.avatar) {
    formData.append('avatar', files.avatar);
  }
  if (files.cover) {
    formData.append('cover', files.cover);
  }
  const response = await apiClient.post<ApiResponse<{ user: UserDTO }>>(
    '/auth/me/media',
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
  return response.data.data.user;
}
