import { act, render, screen } from '@testing-library/react';
import { SlideOpen } from './SlideOpen';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function renderSlide(open: boolean) {
  return render(
    <SlideOpen open={open}>
      <button type="button">Inside</button>
    </SlideOpen>,
  );
}

describe('SlideOpen', () => {
  it('renders nothing while shut', () => {
    renderSlide(false);

    expect(screen.queryByText('Inside')).not.toBeInTheDocument();
  });

  it('shows its children once open', () => {
    const { rerender } = renderSlide(false);

    rerender(
      <SlideOpen open>
        <button type="button">Inside</button>
      </SlideOpen>,
    );

    expect(screen.getByRole('button', { name: 'Inside' })).toBeVisible();
  });

  it('keeps its children while sliding shut, out of reach, then drops them', () => {
    const { rerender } = renderSlide(true);

    rerender(
      <SlideOpen open={false}>
        <button type="button">Inside</button>
      </SlideOpen>,
    );

    // Still there to slide shut, but hidden from assistive tech and the keyboard
    expect(screen.getByText('Inside')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Inside' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Inside').closest('[inert]')).not.toBeNull();

    act(() => vi.advanceTimersByTime(200));

    expect(screen.queryByText('Inside')).not.toBeInTheDocument();
  });
});
