import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CameraForm } from './CameraForm';
import { useAppStore } from '../../store/useAppStore';
import type { SurveillanceNode } from '../../types/surveillance';

describe('CameraForm', () => {
  beforeEach(() => {
    useAppStore.setState({ privacyModalOpen: false });
  });

  it('disables submit and prompts user when coords are null in add mode', () => {
    render(
      <CameraForm
        mode="add"
        coords={null}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(
      screen.getByText('Click on the map to drop the camera pin.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create Camera' })).toBeDisabled();
  });

  it('rejects invalid bearing before calling onSubmit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    const invalidNode: SurveillanceNode = {
      id: 12345,
      version: 1,
      lat: 51.5074,
      lon: -0.1278,
      tags: {
        man_made: 'surveillance',
        'camera:direction': 'not-a-bearing',
      },
    };

    render(
      <CameraForm
        mode="edit"
        initialNode={invalidNode}
        coords={{ lat: invalidNode.lat, lon: invalidNode.lon }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Save Camera' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Direction must be a bearing between 0° and 359°/i,
    );
  });

  it('clamps out-of-range numeric direction input to 359 degrees', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <CameraForm
        mode="add"
        coords={{ lat: 51.5074, lon: -0.1278 }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    const directionInput = screen.getByLabelText('Camera direction in degrees');
    await user.type(directionInput, '999');
    expect(directionInput).toHaveValue(359);

    await user.click(screen.getByRole('button', { name: 'Create Camera' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].tags['camera:direction']).toBe('359');
  });

  it('syncs surveillance:type to ALPR when creating an ALPR camera', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <CameraForm
        mode="add"
        coords={{ lat: 51.5074, lon: -0.1278 }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Camera Type'), 'alpr');
    await user.selectOptions(screen.getByLabelText('Mount'), 'pole');
    await user.selectOptions(screen.getByLabelText('Zone'), 'traffic');
    await user.type(screen.getByLabelText('Operator'), 'City Police');
    await user.click(screen.getByRole('button', { name: 'Create Camera' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      lat: 51.5074,
      lon: -0.1278,
      comment: 'Add surveillance camera (CCTV Hopper)',
      tags: {
        man_made: 'surveillance',
        'surveillance:type': 'ALPR',
        'camera:type': 'alpr',
        'camera:mount': 'pole',
        'surveillance:zone': 'traffic',
        'camera:direction': undefined,
        'camera:angle': undefined,
        operator: 'City Police',
        'surveillance:signage': undefined,
        note: undefined,
      },
    });
  });

  it('preserves unrecognized mount, zone, and gunshot_detector surveillance:type on edit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    const existingNode: SurveillanceNode = {
      id: 998877,
      version: 3,
      lat: 51.51,
      lon: -0.13,
      tags: {
        man_made: 'surveillance',
        'surveillance:type': 'gunshot_detector',
        'camera:mount': 'bollard' as unknown as SurveillanceNode['tags']['camera:mount'],
        'surveillance:zone': 'bank' as unknown as SurveillanceNode['tags']['surveillance:zone'],
        operator: 'Original Operator',
      },
    };

    render(
      <CameraForm
        mode="edit"
        initialNode={existingNode}
        coords={{ lat: existingNode.lat, lon: existingNode.lon }}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Save Camera' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].tags).toMatchObject({
      man_made: 'surveillance',
      'surveillance:type': 'gunshot_detector',
      'camera:mount': 'bollard',
      'surveillance:zone': 'bank',
      operator: 'Original Operator',
    });
  });

  it('closes on Escape only when privacyModalOpen is false', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(
      <CameraForm
        mode="add"
        coords={{ lat: 51.5074, lon: -0.1278 }}
        onSubmit={vi.fn()}
        onCancel={onCancel}
      />,
    );

    useAppStore.setState({ privacyModalOpen: true });
    await user.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();

    useAppStore.setState({ privacyModalOpen: false });
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
