import { Component, createRef, type ReactNode } from 'react';
import { prefersReducedMotion } from '@/lib/reducedMotion';

const SLIDE_MS = 400;

/** Edges each tile as it slides, so those crossing stay apart to the eye. */
const LIFTED = '0 0 0 1px rgb(0 0 0 / 0.15), 0 2px 6px rgb(0 0 0 / 0.25)';

type Props = {
  /** The tiles slide whenever this changes, and at no other time. */
  arrangement: unknown;
  className?: string;
  children: ReactNode;
};

/** Where each tile's centre is on the screen, by its `data-tile`. */
type Places = Map<string, { x: number; y: number }>;

/**
 * Slides a wall's tiles from where they were to where they now are, as when
 * a group is found. A tile is any element inside with a `data-tile` of its
 * own, and is followed by it even when drawn by another element. It's there
 * for anyone to read in the page, so on the audience screen it mustn't say
 * which group a tile is in. Only what's seen moves: the page itself changes at once, so focus
 * and assistive tech never wait. With reduced motion, tiles move at once.
 *
 * A class, as only `getSnapshotBeforeUpdate` can see where tiles are just
 * before a change, wherever it comes from; hooks have no equivalent.
 */
export class SlidingTiles extends Component<Props> {
  private container = createRef<HTMLDivElement>();
  private slides: Animation[] = [];
  private starting = 0;

  private tiles() {
    return [
      ...this.container.current!.querySelectorAll<HTMLElement>('[data-tile]'),
    ].map((element) => ({ key: element.dataset.tile!, element }));
  }

  // Mid-slide, where a tile has got to, so one interrupted carries on from there
  getSnapshotBeforeUpdate(before: Props): Places | null {
    if (before.arrangement === this.props.arrangement) return null;
    if (prefersReducedMotion()) return null;
    return new Map(
      this.tiles().map(({ key, element }) => [key, centreOf(element)]),
    );
  }

  componentDidUpdate(_: Props, __: unknown, places: Places | null) {
    if (!places) return;
    cancelAnimationFrame(this.starting);
    this.slides.forEach((slide) => slide.cancel());
    const moves = this.tiles().flatMap(({ key, element }) => {
      const from = places.get(key);
      if (!from) return [];
      const to = centreOf(element);
      const [x, y] = [from.x - to.x, from.y - to.y];
      return x || y ? [{ element, x, y }] : [];
    });
    // Before the next paint, but after focus moves with this change, so the
    // page scrolls to where the focused tile ends up, not where it starts
    this.starting = requestAnimationFrame(() => {
      this.slides = moves.map(({ element, x, y }) =>
        element.animate(
          [
            { transform: `translate(${x}px, ${y}px)`, boxShadow: LIFTED },
            { boxShadow: LIFTED, offset: 0.8 },
            { transform: 'none', boxShadow: 'none' },
          ],
          { duration: SLIDE_MS, easing: 'ease-in-out' },
        ),
      );
    });
  }

  componentWillUnmount() {
    cancelAnimationFrame(this.starting);
  }

  render() {
    return (
      <div ref={this.container} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}

function centreOf(element: HTMLElement) {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}
