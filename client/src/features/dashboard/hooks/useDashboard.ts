import { useQuery } from '@tanstack/react-query';
import {
  fetchDashboardActivity,
  fetchDashboardStats,
  fetchRagAnalytics,
} from '../api/dashboard.api';

export const dashboardQueryKeys = {
  all: ['dashboard'] as const,
  stats: ['dashboard', 'stats'] as const,
  activity: ['dashboard', 'activity'] as const,
  ragAnalytics: ['dashboard', 'rag-analytics'] as const,
};

export function useDashboardStats() {
  return useQuery({
    queryKey: dashboardQueryKeys.stats,
    queryFn: fetchDashboardStats,
    staleTime: 15_000,
  });
}

export function useDashboardActivity() {
  return useQuery({
    queryKey: dashboardQueryKeys.activity,
    queryFn: fetchDashboardActivity,
    staleTime: 15_000,
  });
}

export function useRagAnalytics() {
  return useQuery({
    queryKey: dashboardQueryKeys.ragAnalytics,
    queryFn: fetchRagAnalytics,
    staleTime: 15_000,
  });
}
