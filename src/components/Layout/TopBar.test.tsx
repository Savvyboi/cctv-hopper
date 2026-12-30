import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import type { SurveillanceNode } from '../../types/surveillance';
import { TopBar, parseLocalCoordinates } from './TopBar';

function makeCamera(overrides: Partial<SurveillanceNode> & { id: number }): SurveillanceNode {
  return {
    version: 1,
    lat: 51.5074,
    lon: -0.1278,
    tags: {
      man_made: 'surveillance',
      'surveillance:type': 'camera',
      'camera:type': 'fixed',
      operator: 'City Council',
      'surveillance:signage': 'yes',
    },
    ...overrides,
  };
}

const SAMPLE_CAMERAS: Record<number, SurveillanceNode> = {
  1: makeCamera({ id: 1 }),
  2: makeCamera({
    id: 2,
    tags: {
      man_made: 'surveillance',
      'surveillance:type': 'camera',
      'camera:type': 'dome',
      'surveillance:signage': 'yes',
    },
  }),
  3: makeCamera({
    id: 3,
    tags: {
      man_made: 'surveillance',
      'surveillance:type': 'ALPR',
      operator: 'Traffic Police',
      'surveillance:signage': 'unknown',
    },
  }),
  4: makeCamera({
    id: 4,
    tags: {
      man_made: 'surveillance',
      'surveillance:type': 'camera',
      'camera:type': 'fixed',
      operator: 'Local Transit',
    },
  }),
};

describe('parseLocalCoordinates', () => {
  it('parses comma-separated lat, lon coordinates', () => {
    expect(parseLocalCoordinates('51.5074, -0.1278')).toEqual({
      lat: 51.5074,
      lon: -0.1278,
    });
    expect(parseLocalCoordinates('  -33.8688 ,  151.2093  ')).toEqual({
      lat: -33.8688,
      lon: 151.2093,
    });
  });

  it('parses space-separated coordinates', () => {
    expect(parseLocalCoordinates('40.7128 -74.0060')).toEqual({
      lat: 40.7128,
      lon: -74.006,
    });
    expect(parseLocalCoordinates('+48.8566   +2.3522')).toEqual({
      lat: 48.8566,
      lon: 2.3522,
    });
  });

  it('parses OSM #map=z/lat/lon URLs and bare hashes', () => {
    expect(
      parseLocalCoordinates('https://www.openstreetmap.org/#map=16/51.5074/-0.1278'),
    ).toEqual({
      lat: 51.5074,
      lon: -0.1278,
      zoom: 16,
    });
    expect(parseLocalCoordinates('#map=14.5/35.6762/139.6503')).toEqual({
      lat: 35.6762,
      lon: 139.6503,
      zoom: 14.5,
    });
    expect(
      parseLocalCoordinates('https://www.openstreetmap.org/?layers=N#map=18/51.5/-0.12&foo=bar'),
    ).toEqual({
      lat: 51.5,
      lon: -0.12,
      zoom: 18,
    });
  });

  it('rejects out-of-range coordinates and zoom levels', () => {
    expect(parseLocalCoordinates('91, 0')).toBeNull();
    expect(parseLocalCoordinates('-90.1, 0')).toBeNull();
    expect(parseLocalCoordinates('0, 181')).toBeNull();
    expect(parseLocalCoordinates('0, -180.5')).toBeNull();
    expect(parseLocalCoordinates('#map=0/51.5/-0.1')).toBeNull();
    expect(parseLocalCoordinates('#map=23/51.5/-0.1')).toBeNull();
    expect(parseLocalCoordinates('#map=16/95/-0.1')).toBeNull();
  });

  it('returns null for plain text and empty input', () => {
    expect(parseLocalCoordinates('')).toBeNull();
    expect(parseLocalCoordinates('   ')).toBeNull();
    expect(parseLocalCoordinates('City Council')).toBeNull();
    expect(parseLocalCoordinates('camera 12345')).toBeNull();
    expect(parseLocalCoordinates('51.5074')).toBeNull();
  });
});

describe('TopBar', () => {
  beforeEach(() => {
    useAppStore.setState({
      cameras: SAMPLE_CAMERAS,
      filter: 'all',
      searchQuery: '',
      showFov: true,
      flyToTarget: null,
      auth: {
        isConfigured: true,
        isAuthenticated: false,
        user: null,
        isLoading: false,
      },
    });
  });

  it('renders filter chips with live counts and updates filter on click', async () => {
    const user = userEvent.setup();
    render(<TopBar />);

    const allBtn = screen.getByRole('button', { name: /All/i });
    const fixedBtn = screen.getByRole('button', { name: /Fixed/i });
    const domeBtn = screen.getByRole('button', { name: /Dome/i });
    const alprBtn = screen.getByRole('button', { name: /ALPR/i });
    const missingBtn = screen.getByRole('button', { name: /Missing Info/i });

    expect(within(allBtn).getByText('4')).toBeInTheDocument();
    expect(within(fixedBtn).getByText('2')).toBeInTheDocument();
    expect(within(domeBtn).getByText('1')).toBeInTheDocument();
    expect(within(alprBtn).getByText('1')).toBeInTheDocument();
    expect(within(missingBtn).getByText('3')).toBeInTheDocument();

    expect(allBtn).toHaveAttribute('aria-pressed', 'true');
    expect(domeBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(domeBtn);
    expect(useAppStore.getState().filter).toBe('dome');
    expect(domeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(allBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(missingBtn);
    expect(useAppStore.getState().filter).toBe('missing_info');
  });

  it('toggles showFov when clicking the FOV button', async () => {
    const user = userEvent.setup();
    render(<TopBar />);

    const fovBtn = screen.getByRole('button', { name: /FOV/i });
    expect(fovBtn).toHaveAttribute('aria-pressed', 'true');

    await user.click(fovBtn);
    expect(useAppStore.getState().showFov).toBe(false);
    expect(fovBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(fovBtn);
    expect(useAppStore.getState().showFov).toBe(true);
  });

  it('updates flyToTarget when submitting coordinates and clears search query', async () => {
    const user = userEvent.setup();
    render(<TopBar />);

    const input = screen.getByRole('searchbox', {
      name: /filter cameras or paste coordinates/i,
    });

    await user.type(input, '51.5074, -0.1278{Enter}');
    const target = useAppStore.getState().flyToTarget;
    expect(target).not.toBeNull();
    expect(target?.lat).toBeCloseTo(51.5074);
    expect(target?.lon).toBeCloseTo(-0.1278);

    const clearBtn = screen.getByRole('button', { name: /clear search/i });
    await user.click(clearBtn);
    expect(useAppStore.getState().searchQuery).toBe('');
  });

  it('updates flyToTarget with zoom when submitting an OSM map hash URL', async () => {
    const user = userEvent.setup();
    render(<TopBar />);

    const input = screen.getByRole('searchbox', {
      name: /filter cameras or paste coordinates/i,
    });

    await user.type(input, 'https://www.openstreetmap.org/#map=17/52.52/13.405{Enter}');
    const target = useAppStore.getState().flyToTarget;
    expect(target?.lat).toBeCloseTo(52.52);
    expect(target?.lon).toBeCloseTo(13.405);
    expect(target?.zoom).toBe(17);
  });

  it('handles Sign in when logged out and displays username + Logout when authenticated', async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    const onLogout = vi.fn();

    const { rerender } = render(<TopBar onLogin={onLogin} onLogout={onLogout} />);

    const signInBtn = screen.getByRole('button', { name: /sign in/i });
    await user.click(signInBtn);
    expect(onLogin).toHaveBeenCalledTimes(1);

    act(() => {
      useAppStore.setState({
        auth: {
          isConfigured: true,
          isAuthenticated: true,
          user: { id: '42', displayName: 'MapperAlice' },
          isLoading: false,
        },
      });
    });
    rerender(<TopBar onLogin={onLogin} onLogout={onLogout} />);

    expect(screen.getByText('MapperAlice')).toBeInTheDocument();
    const logoutBtn = screen.getByRole('button', { name: /logout/i });
    await user.click(logoutBtn);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('calls onAddCamera and onOpenPrivacy when clicked', async () => {
    const user = userEvent.setup();
    const onAddCamera = vi.fn();
    const onOpenPrivacy = vi.fn();

    render(<TopBar onAddCamera={onAddCamera} onOpenPrivacy={onOpenPrivacy} />);

    await user.click(screen.getByRole('button', { name: /add camera/i }));
    expect(onAddCamera).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /privacy notice/i }));
    expect(onOpenPrivacy).toHaveBeenCalledTimes(1);
  });
});
