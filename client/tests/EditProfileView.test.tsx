import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import EditProfileView from '../src/features/settings/views/EditProfileView';
import * as authApi from '../src/features/auth/api/auth.api';
import { useAuthStore } from '../src/core/store/authStore';

describe('EditProfileView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        name: 'Alice Vance',
        organization: 'Acme Corp',
        email: 'alice@acme.io',
        avatarUrl: null,
        coverUrl: null,
        createdAt: '2026-11-27T00:00:00.000Z',
      },
      isAuthenticated: true,
      hasCheckedAuth: true,
    });
  });

  it('updates profile via PATCH /auth/me, uploads avatar media, and opens Delete Account modal', async () => {
    const user = userEvent.setup();
    const updateSpy = vi.spyOn(authApi, 'updateProfile').mockResolvedValue({
      id: 'user-1',
      name: 'Alice Updated',
      organization: 'Acme Corp',
      email: 'alice@acme.io',
      avatarUrl: null,
      coverUrl: null,
      createdAt: '2026-11-27T00:00:00.000Z',
    });
    const mediaSpy = vi.spyOn(authApi, 'uploadProfileMedia').mockResolvedValue({
      id: 'user-1',
      name: 'Alice Updated',
      organization: 'Acme Corp',
      email: 'alice@acme.io',
      avatarUrl: 'https://res.cloudinary.com/demo/image/upload/avatar.png',
      coverUrl: null,
      createdAt: '2026-11-27T00:00:00.000Z',
    });

    const { container } = render(
      <MemoryRouter>
        <EditProfileView />
      </MemoryRouter>
    );

    const fileInput = container.querySelectorAll('input[type="file"]')[1] as HTMLInputElement;
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'avatar.png', {
      type: 'image/png',
    });
    await user.upload(fileInput, pngFile);

    await waitFor(() => {
      expect(mediaSpy).toHaveBeenCalledWith({ avatar: pngFile });
    });
    expect(screen.getByText('Profile photo saved.')).toBeInTheDocument();

    const nameInput = screen.getByLabelText('Full Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Alice Updated');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        name: 'Alice Updated',
        organization: 'Acme Corp',
        email: 'alice@acme.io',
      });
    });

    expect(screen.getByText('Profile changes saved.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete Account' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Delete Account?')).toBeInTheDocument();
  });
});
