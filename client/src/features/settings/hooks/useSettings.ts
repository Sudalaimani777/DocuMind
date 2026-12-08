import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DiagnosticProviderType, UpdateSettingsInput } from '@documind/shared';
import {
  fetchSettings,
  fetchSystemHealth,
  testProviderConnection,
  updateSettings,
} from '../api/settings.api';

export const settingsQueryKeys = {
  all: ['settings'] as const,
  health: ['system-health'] as const,
};

export function useSettings() {
  return useQuery({
    queryKey: settingsQueryKeys.all,
    queryFn: fetchSettings,
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateSettingsInput) => updateSettings(payload),
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: settingsQueryKeys.all });
      const previous = queryClient.getQueryData(settingsQueryKeys.all);
      queryClient.setQueryData(settingsQueryKeys.all, (old: Record<string, unknown> | undefined) => ({
        ...(old ?? {}),
        activeAiProvider: payload.activeAiProvider,
        chunkSize: payload.chunkSize,
        chunkOverlap: payload.chunkOverlap,
      }));
      return { previous };
    },
    onError: (_err, _payload, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(settingsQueryKeys.all, context.previous);
      }
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(settingsQueryKeys.all, updated);
    },
  });
}

export function useTestConnection() {
  return useMutation({
    mutationFn: (provider: DiagnosticProviderType) => testProviderConnection(provider),
  });
}

export function useSystemHealth() {
  return useQuery({
    queryKey: settingsQueryKeys.health,
    queryFn: fetchSystemHealth,
    refetchInterval: 30_000,
  });
}
