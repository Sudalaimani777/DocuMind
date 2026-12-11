import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SettingsView from '../src/features/settings/views/SettingsView';
import { useAuthStore } from '../src/core/store/authStore';

function renderSettings() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SettingsView />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('SettingsView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        name: 'Alice Vance',
        organization: 'Acme Corp',
        email: 'alice@acme.io',
        createdAt: '2026-11-27T00:00:00.000Z',
      },
      isAuthenticated: true,
      hasCheckedAuth: true,
    });
  });

  it('renders account profile, Edit Profile link, and bottom Sign Out / Delete Account actions without AI assistant picker', async () => {
    const user = userEvent.setup();

    renderSettings();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    });

    expect(screen.getByText('Alice Vance')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Edit Profile/i })).toHaveAttribute(
      'href',
      '/settings/profile'
    );
    expect(screen.queryByText(/Default AI Assistant/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/pgvector/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign Out/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Delete Account/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Delete Account?')).toBeInTheDocument();
  });
});
