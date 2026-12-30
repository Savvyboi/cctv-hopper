import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SurveillanceNode } from '../../types/surveillance';
import { CameraDetails } from './CameraDetails';

function makeCamera(
  overrides: Partial<SurveillanceNode> & {
    tags?: Partial<SurveillanceNode['tags']>;
  } = {},
): SurveillanceNode {
  const { tags, ...rest } = overrides;
  return {
    id: 123456789,
    version: 3,
    lat: 51.507351,
    lon: -0.127758,
    ...rest,
    tags: {
      man_made: 'surveillance',
      ...tags,
    },
  };
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

describe('CameraDetails', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('renders camera type, mount, zone, direction, angle, operator, coordinates, version, and note cleanly', () => {
    const camera = makeCamera({
      id: 98765,
      version: 7,
      lat: 48.856614,
      lon: 2.352222,
      tags: {
        man_made: 'surveillance',
        'camera:type': 'fixed',
        'camera:mount': 'street_lamp',
        'surveillance:zone': 'traffic',
        'camera:direction': '90',
        'camera:angle': '-30',
        operator: 'City Transit Authority',
        note: 'Monitoring eastbound crosswalk',
        'surveillance:signage': 'yes',
        check_date: getTodayIsoDate(),
      },
    });

    const { container } = render(<CameraDetails camera={camera} onClose={vi.fn()} />);

    expect(screen.getByRole('complementary', { name: 'Camera details' })).toBeInTheDocument();
    expect(screen.getByText('Fixed')).toBeInTheDocument();
    expect(screen.getByText('#98765')).toBeInTheDocument();
    expect(screen.getByText('Street Lamp')).toBeInTheDocument();
    expect(screen.getByText('Traffic')).toBeInTheDocument();
    expect(screen.getByText('90° (E)')).toBeInTheDocument();
    expect(screen.getByText('-30')).toBeInTheDocument();
    expect(screen.getByText('City Transit Authority')).toBeInTheDocument();
    expect(screen.getByText('Monitoring eastbound crosswalk')).toBeInTheDocument();
    expect(screen.getByText(/48\.856614,\s*2\.352222/)).toBeInTheDocument();
    expect(screen.getByText('v7')).toBeInTheDocument();

    const rotatedArrow = container.querySelector('svg[style*="rotate(90deg)"]');
    expect(rotatedArrow).toBeInTheDocument();
  });

  it('resolves ALPR cameras and formats cardinal directions', () => {
    const camera = makeCamera({
      tags: {
        man_made: 'surveillance',
        'surveillance:type': 'ALPR',
        'camera:direction': 'SW',
      },
    });

    const { container } = render(<CameraDetails camera={camera} onClose={vi.fn()} />);

    expect(screen.getByText('ALPR')).toBeInTheDocument();
    expect(screen.getByText('225° (SW)')).toBeInTheDocument();
    expect(container.querySelector('svg[style*="rotate(225deg)"]')).toBeInTheDocument();
  });

  it('shows "Unknown / Undisclosed" badge when operator is missing or whitespace', () => {
    const missingOperator = makeCamera({
      tags: {
        man_made: 'surveillance',
      },
    });

    const { rerender } = render(
      <CameraDetails camera={missingOperator} onClose={vi.fn()} />,
    );
    expect(screen.getByText('Unknown / Undisclosed')).toBeInTheDocument();

    const whitespaceOperator = makeCamera({
      tags: {
        man_made: 'surveillance',
        operator: '   \t  ',
      },
    });
    rerender(<CameraDetails camera={whitespaceOperator} onClose={vi.fn()} />);
    expect(screen.getByText('Unknown / Undisclosed')).toBeInTheDocument();
  });

  it('marks check_date older than 1 year as stale and recent dates as verified recently', () => {
    const staleCamera = makeCamera({
      tags: {
        man_made: 'surveillance',
        check_date: '2020-01-15',
      },
    });

    const { rerender } = render(
      <CameraDetails camera={staleCamera} onClose={vi.fn()} />,
    );
    expect(screen.getByText('2020-01-15')).toBeInTheDocument();
    expect(screen.getByText('Stale (>1 yr)')).toBeInTheDocument();
    expect(screen.queryByText('Verified recently')).not.toBeInTheDocument();

    const today = getTodayIsoDate();
    const recentCamera = makeCamera({
      tags: {
        man_made: 'surveillance',
        check_date: today,
      },
    });

    rerender(<CameraDetails camera={recentCamera} onClose={vi.fn()} />);
    expect(screen.getByText(today)).toBeInTheDocument();
    expect(screen.getByText('Verified recently')).toBeInTheDocument();
    expect(screen.queryByText('Stale (>1 yr)')).not.toBeInTheDocument();
  });

  it('renders "Never verified" when check_date is absent', () => {
    const camera = makeCamera();

    render(<CameraDetails camera={camera} onClose={vi.fn()} />);

    expect(screen.getByText('Never verified')).toBeInTheDocument();
  });

  it('renders signage compliance states for yes, no, unknown, and missing', () => {
    const { rerender } = render(
      <CameraDetails
        camera={makeCamera({
          tags: { man_made: 'surveillance', 'surveillance:signage': 'yes' },
        })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Signage Visible')).toBeInTheDocument();

    rerender(
      <CameraDetails
        camera={makeCamera({
          tags: { man_made: 'surveillance', 'surveillance:signage': 'no' },
        })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('No Signage Posted')).toBeInTheDocument();

    rerender(
      <CameraDetails
        camera={makeCamera({
          tags: { man_made: 'surveillance', 'surveillance:signage': 'unknown' },
        })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Signage Unaudited')).toBeInTheDocument();

    rerender(
      <CameraDetails
        camera={makeCamera({
          tags: { man_made: 'surveillance' },
        })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Signage Unaudited')).toBeInTheDocument();
  });

  it('renders direct OSM node link with matching href and rel="noopener noreferrer"', () => {
    vi.stubEnv('VITE_OSM_API_URL', 'https://api.openstreetmap.org');
    const camera = makeCamera({ id: 445566 });

    const { rerender } = render(<CameraDetails camera={camera} onClose={vi.fn()} />);
    const prodLink = screen.getByRole('link', { name: 'View on OpenStreetMap' });
    expect(prodLink).toHaveAttribute('href', 'https://www.openstreetmap.org/node/445566');
    expect(prodLink).toHaveAttribute('target', '_blank');
    expect(prodLink).toHaveAttribute('rel', 'noopener noreferrer');

    vi.stubEnv('VITE_OSM_API_URL', 'https://master.apis.dev.openstreetmap.org');
    rerender(<CameraDetails camera={makeCamera({ id: 445567 })} onClose={vi.fn()} />);
    const devLink = screen.getByRole('link', { name: 'View on OpenStreetMap Dev' });
    expect(devLink).toHaveAttribute(
      'href',
      'https://master.apis.dev.openstreetmap.org/node/445567',
    );
    expect(devLink).toHaveAttribute('target', '_blank');
    expect(devLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('calls onVerify, onEdit, and onClose when clicked and disables verify while verifying', async () => {
    const user = userEvent.setup();
    const camera = makeCamera({ id: 778899 });
    const onVerify = vi.fn();
    const onEdit = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <CameraDetails
        camera={camera}
        onClose={onClose}
        onVerify={onVerify}
        onEdit={onEdit}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Verify (Still Here)' }));
    expect(onVerify).toHaveBeenCalledTimes(1);
    expect(onVerify).toHaveBeenCalledWith(camera);

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(camera);

    await user.click(screen.getByRole('button', { name: 'Close camera details' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <CameraDetails
        camera={camera}
        onClose={onClose}
        onVerify={onVerify}
        onEdit={onEdit}
        isVerifying
      />,
    );
    expect(screen.getByRole('button', { name: 'Verify (Still Here)' })).toBeDisabled();
  });
});
