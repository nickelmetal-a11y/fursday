import React from 'react';
import { render, screen, act } from '@testing-library/react';
import RotatingWords from './RotatingWords';

const WORDS = ['a host', 'a walker', 'a daycare', 'a stay'];

describe('RotatingWords', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('R1: shows the first word and stays still under tests', () => {
    render(<RotatingWords words={WORDS} />);
    expect(screen.getByText('a host')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(10000); });
    expect(screen.getByText('a host')).toBeInTheDocument();
  });

  test('R2: when active it moves to the next word and wraps round', () => {
    render(<RotatingWords words={WORDS} active every={1000} />);
    act(() => { jest.advanceTimersByTime(1000); });
    expect(screen.getByText('a walker')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(3000); });
    expect(screen.getByText('a host')).toBeInTheDocument();
  });

  test('R3: a single word never rotates', () => {
    render(<RotatingWords words={['a host']} active every={500} />);
    act(() => { jest.advanceTimersByTime(3000); });
    expect(screen.getByText('a host')).toBeInTheDocument();
  });

  test('R4: stops its timer when removed', () => {
    const { unmount } = render(<RotatingWords words={WORDS} active every={500} />);
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
