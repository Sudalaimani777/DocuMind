import type {
  ApiResponse,
  DashboardActivityItemDTO,
  DashboardStatsDTO,
  RagAnalyticsDTO,
} from '@documind/shared';
import { apiClient } from '../../../core/api/client';

export async function fetchDashboardStats(): Promise<DashboardStatsDTO> {
  const { data } = await apiClient.get<ApiResponse<DashboardStatsDTO>>('/dashboard/stats');
  return data.data;
}

export async function fetchDashboardActivity(): Promise<DashboardActivityItemDTO[]> {
  const { data } = await apiClient.get<ApiResponse<DashboardActivityItemDTO[]>>(
    '/dashboard/activity'
  );
  return data.data;
}

export async function fetchRagAnalytics(): Promise<RagAnalyticsDTO> {
  const { data } = await apiClient.get<ApiResponse<RagAnalyticsDTO>>('/dashboard/rag-analytics');
  return data.data;
}
