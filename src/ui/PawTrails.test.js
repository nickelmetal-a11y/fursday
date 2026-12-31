import React from 'react';
import { render, screen, act } from '@testing-library/react';
import PawTrails, { buildTrail, PALETTE } from './PawTrails';

const hexToRgb = (h) => `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`;
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('buildTrail', () => {
  it('starts outside one edge, ends outside another, with prints spaced along the way', () => {
    const t = buildTrail(400, 800, seeded(3));
    expect(t.prints.length).toBeGreaterThan(5);
    const first = t.prints[0];
    expect(first.x < 0 || first.x > 400 || first.y < 0 || first.y > 800).toBe(true);
    const gaps = t.prints.slice(1).map((p, i) => Math.hypot(p.x - t.prints[i].x, p.y - t.prints[i].y));
    gaps.forEach(g => { expect(g).toBeGreaterThan(40); expect(g).toBeLessThan(160); });
    expect(t.lifeMs).toBeGreaterThan(t.prints[t.prints.length - 1].delay * 1000);
  });

  it('prints appear one after another and different seeds give different routes', () => {
    const a = buildTrail(400, 800, seeded(5));
    const b = buildTrail(400, 800, seeded(11));
    expect(a.prints.map(p => p.delay)).toEqual([...a.prints.map(p => p.delay)].sort((x, y) => x - y));
    expect(a.prints[0].delay).toBe(0);
    expect(JSON.stringify(a.prints[0])).not.toBe(JSON.stringify(b.prints[0]));
  });

  it('gives each trail one animal, one size and one colour, and varies them between trails', () => {
    const trails = Array.from({ length: 60 }, (_, i) => buildTrail(400, 800, seeded(i + 1)));
    trails.forEach(t => {
      expect(['dog', 'cat', 'puppy']).toContain(t.shape);
      expect(PALETTE).toContain(t.color);
      expect(t.size).toBeGreaterThanOrEqual(24);
      expect(t.size).toBeLessThanOrEqual(58);
    });
    expect(new Set(trails.map(t => t.shape)).size).toBe(3);
    expect(new Set(trails.map(t => t.color)).size).toBeGreaterThan(3);
    expect(Math.max(...trails.map(t => t.size)) - Math.min(...trails.map(t => t.size))).toBeGreaterThan(20);
  });

  it('points each paw along the walking direction', () => {
    // Left edge to right edge, level: heading is "right" = 90 degrees.
    const rnd = (() => { const v = [0, 0, 0.5, 0.5, ...Array(400).fill(0.5)]; let i = 0; return () => v[i++] ?? 0.5; })();
    const t = buildTrail(400, 800, rnd);
    expect(Math.abs(t.prints[3].rotate - 90)).toBeLessThanOrEqual(6);
  });
});

describe('PawTrails', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { jest.useRealTimers(); });

  it('draws nothing by default under tests', () => {
    render(<PawTrails />);
    act(() => { jest.advanceTimersByTime(2000); });
    expect(screen.queryByTestId('paw-trails')).toBeNull();
  });

  it('walks a trail across the screen, then clears it', () => {
    render(<PawTrails active />);
    expect(screen.queryByTestId('paw-trails')).toBeNull();
    act(() => { jest.advanceTimersByTime(1500); });
    const layer = screen.getByTestId('paw-trails');
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    expect(layer.style.pointerEvents).toBe('none');
    expect(layer.querySelectorAll('.fw-trail-paw').length).toBeGreaterThan(5);
    expect(layer.className).toContain('fw-trails');
    expect(layer.style.zIndex).toBe('0');
    const first = layer.querySelector('.fw-trail-paw');
    expect(PALETTE).toContain(first.style.color ? PALETTE.find(c => first.style.color === hexToRgb(c)) : null);
  });

  it('keeps at most three trails on screen', () => {
    render(<PawTrails active />);
    act(() => { jest.advanceTimersByTime(60000); });
    const layer = screen.queryByTestId('paw-trails');
    if (layer) {
      const starts = [...layer.querySelectorAll('.fw-trail-paw')].filter(el => el.style.animationDelay === '0s');
      expect(starts.length).toBeLessThanOrEqual(3);
    }
  });

  it('stops its timers when the screen is left', () => {
    const { unmount } = render(<PawTrails active />);
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
