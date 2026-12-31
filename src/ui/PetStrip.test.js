import React from 'react';
import { render, screen, cleanup, act } from '@testing-library/react';
import PetStrip, { PetScene, pickKind, PET_KINDS, PET_CLIPS, DWELL_MS, FADE_MS } from './PetStrip';
import { pickScene, BREED_IDS, BREEDS } from './WagDog';
import { HOME_SCENE_IDS } from './HomeScenes';

const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('pickKind', () => {
  it('never repeats the last choice and reaches every other kind', () => {
    const rnd = seeded(7);
    const seen = new Set();
    PET_KINDS.forEach(avoid => {
      for (let i = 0; i < 80; i++) {
        const k = pickKind(rnd, avoid);
        expect(k).not.toBe(avoid);
        seen.add(k);
      }
    });
    expect([...seen].sort()).toEqual([...PET_KINDS].sort());
  });
});

describe('pickScene (walking dog)', () => {
  it('never repeats the previous breed and uses every breed over time', () => {
    const rnd = seeded(11);
    const seen = new Set();
    BREED_IDS.forEach(avoid => {
      for (let i = 0; i < 60; i++) {
        const s = pickScene(rnd, avoid);
        expect(s.breed).not.toBe(avoid);
        seen.add(s.breed);
      }
    });
    expect(seen.size).toBe(BREED_IDS.length);
  });

  it('varies the person between calls', () => {
    const rnd = seeded(3);
    const looks = new Set(Array.from({ length: 40 }, () => { const s = pickScene(rnd); return `${s.shirt}${s.skin}${s.hair}${s.cap}${s.pony}`; }));
    expect(looks.size).toBeGreaterThan(10);
  });
});

describe('PetScene', () => {
  it('draws the walking dog, every home scene for every breed, and a clip', () => {
    const { unmount } = render(<PetScene kind="walk" />);
    expect(screen.getByTestId('wag-dog')).toBeInTheDocument();
    unmount();
    HOME_SCENE_IDS.forEach(kind => {
      BREED_IDS.forEach(breed => {
        const { container, unmount: u } = render(<PetScene kind={kind} breed={breed} sofa="#3E5C9A" />);
        expect(screen.getByTestId('pet-scene').getAttribute('data-kind')).toBe(kind);
        expect(container.querySelector('svg')).not.toBeNull();
        u();
      });
    });
    const { container } = render(<PetScene kind="clip" clip="sofa-nap" />);
    const video = container.querySelector('video');
    expect(video.getAttribute('poster')).toBe('/web/dogs/sofa-nap.jpg');
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(screen.getByTestId('pet-scene').getAttribute('aria-hidden')).toBe('true');
  });

  it('has a poster and a video file for every clip', () => {
    const fs = require('fs');
    PET_CLIPS.forEach(c => {
      expect(fs.existsSync(`public/web/dogs/${c}.mp4`)).toBe(true);
      expect(fs.existsSync(`public/web/dogs/${c}.jpg`)).toBe(true);
    });
  });

  it('knows every breed it can draw', () => {
    expect(BREED_IDS.length).toBeGreaterThanOrEqual(7);
    BREED_IDS.forEach(b => expect(BREEDS[b].body).toMatch(/^#/));
  });
});

describe('PetStrip', () => {
  beforeEach(() => localStorage.clear());

  it('draws nothing by default under tests', () => {
    const { container } = render(<PetStrip />);
    expect(container.firstChild).toBeNull();
  });

  it('keeps changing while the page stays open: the old scene fades out, the new one differs, nothing is left running', () => {
    jest.useFakeTimers();
    try {
      const { unmount } = render(<PetStrip active />);
      const kindOf = (root) => (root.querySelector('[data-testid=wag-dog]') ? 'walk' : root.querySelector('[data-kind]').getAttribute('data-kind'));
      const stage = screen.getByTestId('pet-stage');
      const seen = [kindOf(stage)];
      expect(stage.querySelectorAll('.fw-petlayer').length).toBe(1);
      let elapsed = 0;
      for (let i = 0; i < 6; i++) {
        const last = seen[seen.length - 1];
        act(() => { jest.advanceTimersByTime(DWELL_MS[last] - elapsed + 10); });
        expect(stage.querySelector('.fw-pet-out')).not.toBeNull();
        expect(stage.querySelectorAll('.fw-petlayer').length).toBe(2);
        act(() => { jest.advanceTimersByTime(FADE_MS + 10); });
        elapsed = FADE_MS + 20;
        expect(stage.querySelectorAll('.fw-petlayer').length).toBe(1);
        seen.push(kindOf(stage));
      }
      seen.slice(1).forEach((k, i) => expect(k).not.toBe(seen[i]));
      unmount();
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('changes on every refresh: no two page loads in a row show the same thing', () => {
    const kinds = [];
    for (let i = 0; i < 40; i++) {
      render(<PetStrip active />);
      const walk = screen.queryByTestId('wag-dog');
      kinds.push(walk ? 'walk' : screen.getByTestId('pet-scene').getAttribute('data-kind'));
      cleanup();
    }
    kinds.slice(1).forEach((k, i) => expect(k).not.toBe(kinds[i]));
    expect(new Set(kinds).size).toBeGreaterThanOrEqual(4);
  });
});
