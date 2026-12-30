import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getOsmApiUrl, isDevSandbox } from '../../api/auth';
import { PRIVACY_STORAGE_KEY, useAppStore } from '../../store/useAppStore';
import { PrivacyNotice } from './PrivacyNotice';

describe('PrivacyNotice', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppStore.setState({
      privacyAccepted: false,
      privacyModalOpen: false,
      pendingAction: null,
    });
  });

  it('does not render when privacyModalOpen is false', () => {
    render(<PrivacyNotice />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders dialog with public-only, restricted-area, local-only, and OSM publishing guidelines when open', () => {
    useAppStore.setState({ privacyModalOpen: true });
    render(<PrivacyNotice />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', 'privacy-notice-title');

    expect(screen.getByText(/publicly accessible spaces only/i)).toBeInTheDocument();
    expect(screen.getByText(/restricted areas prohibited/i)).toBeInTheDocument();
    expect(
      screen.getByText(/military, diplomatic, or private residential interiors/i),
    ).toBeInTheDocument();
    expect(screen.getByText(PRIVACY_STORAGE_KEY)).toBeInTheDocument();
    expect(screen.getByText(getOsmApiUrl())).toBeInTheDocument();
    expect(
      screen.getByText(isDevSandbox() ? /OSM Dev Sandbox/i : /OpenStreetMap/i),
    ).toBeInTheDocument();
  });

  it('keeps "I Understand & Agree" disabled until the acknowledgement checkbox is checked', async () => {
    const user = userEvent.setup();
    useAppStore.setState({ privacyModalOpen: true });
    render(<PrivacyNotice />);

    const agreeButton = screen.getByRole('button', { name: /I Understand & Agree/i });
    const checkbox = screen.getByRole('checkbox', {
      name: /I understand and agree to map only publicly accessible cameras\./i,
    });

    expect(agreeButton).toBeDisabled();
    expect(checkbox).not.toBeChecked();

    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(agreeButton).toBeEnabled();

    await user.click(checkbox);
    expect(agreeButton).toBeDisabled();
  });

  it('accepts privacy, closes modal, persists flag in localStorage, and invokes queued pendingAction', async () => {
    const user = userEvent.setup();
    const pendingAction = vi.fn();

    useAppStore.setState({
      privacyAccepted: false,
      privacyModalOpen: true,
      pendingAction,
    });

    render(<PrivacyNotice />);

    const checkbox = screen.getByRole('checkbox', {
      name: /I understand and agree to map only publicly accessible cameras\./i,
    });
    const agreeButton = screen.getByRole('button', { name: /I Understand & Agree/i });

    await user.click(checkbox);
    await user.click(agreeButton);

    const state = useAppStore.getState();
    expect(state.privacyAccepted).toBe(true);
    expect(state.privacyModalOpen).toBe(false);
    expect(state.pendingAction).toBeNull();
    expect(localStorage.getItem(PRIVACY_STORAGE_KEY)).toBe('1');
    expect(pendingAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes modal and clears pendingAction without invoking it when Cancel is clicked', async () => {
    const user = userEvent.setup();
    const pendingAction = vi.fn();

    useAppStore.setState({
      privacyAccepted: false,
      privacyModalOpen: true,
      pendingAction,
    });

    render(<PrivacyNotice />);

    await user.click(screen.getByRole('button', { name: /^Cancel$/i }));

    const state = useAppStore.getState();
    expect(state.privacyAccepted).toBe(false);
    expect(state.privacyModalOpen).toBe(false);
    expect(state.pendingAction).toBeNull();
    expect(localStorage.getItem(PRIVACY_STORAGE_KEY)).toBeNull();
    expect(pendingAction).not.toHaveBeenCalled();
  });

  it('closes modal and clears pendingAction without invoking it when Escape is pressed', async () => {
    const user = userEvent.setup();
    const pendingAction = vi.fn();

    useAppStore.setState({
      privacyAccepted: false,
      privacyModalOpen: true,
      pendingAction,
    });

    render(<PrivacyNotice />);

    await user.keyboard('{Escape}');

    const state = useAppStore.getState();
    expect(state.privacyAccepted).toBe(false);
    expect(state.privacyModalOpen).toBe(false);
    expect(state.pendingAction).toBeNull();
    expect(localStorage.getItem(PRIVACY_STORAGE_KEY)).toBeNull();
    expect(pendingAction).not.toHaveBeenCalled();
  });

  it('shows "Guidelines accepted" badge and "Close" button when already accepted', async () => {
    const user = userEvent.setup();
    useAppStore.setState({
      privacyAccepted: true,
      privacyModalOpen: true,
    });

    render(<PrivacyNotice />);

    expect(screen.getByText(/Guidelines accepted/i)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /I Understand & Agree/i }),
    ).not.toBeInTheDocument();

    const closeButton = screen.getByRole('button', { name: /^Close$/i });
    await user.click(closeButton);

    expect(useAppStore.getState().privacyModalOpen).toBe(false);
  });
});
