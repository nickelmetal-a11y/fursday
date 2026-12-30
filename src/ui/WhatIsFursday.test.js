import React from 'react';
import { render, screen, act } from '@testing-library/react';
import WhatIsFursday from './WhatIsFursday';

const steps = (c) => Array.from(c.querySelectorAll('li[data-state]')).map((li) => li.getAttribute('data-state'));

describe('WhatIsFursday: says what Fursday is without getting in the way', () => {
  test('W1: under tests it is still, with the first line and all three steps at rest', () => {
    const { container } = render(<WhatIsFursday />);
    expect(screen.getByText('Trusted care for your baby, near you')).toBeInTheDocument();
    expect(steps(container)).toEqual(['done', 'done', 'done']);
  });

  test('W2: the screen reader gets all four lines once, and the animated copy is hidden from it', () => {
    render(<WhatIsFursday />);
    const region = screen.getByRole('region', { name: 'What Fursday is' });
    expect(region).toHaveTextContent('Meet your host first, free');
    expect(region).toHaveTextContent('Every host is KYC-checked by Fursday');
    expect(region.querySelectorAll(':scope > [aria-hidden="true"]')).toHaveLength(2);
  });

  describe('animated', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('W3: the line fades to the next phrase every few seconds and comes back to the first after the fourth', () => {
      render(<WhatIsFursday active />);
      const visible = () => document.querySelector('div[aria-hidden="true"] > div');
      expect(visible()).toHaveTextContent('Trusted care for your baby, near you');
      act(() => { jest.advanceTimersByTime(3200); });
      expect(visible()).toHaveStyle({ opacity: '0' });
      act(() => { jest.advanceTimersByTime(350); });
      expect(visible()).toHaveTextContent('Meet your host first, free');
      expect(visible()).toHaveStyle({ opacity: '1' });
      act(() => { jest.advanceTimersByTime((3200 + 350) * 3); });
      expect(visible()).toHaveTextContent('Trusted care for your baby, near you');
    });

    test('W4: Find, Meet, Book light up one after another, once, then all rest', () => {
      const { container } = render(<WhatIsFursday active />);
      expect(steps(container)).toEqual(['idle', 'idle', 'idle']);
      act(() => { jest.advanceTimersByTime(500); });
      expect(steps(container)).toEqual(['on', 'idle', 'idle']);
      act(() => { jest.advanceTimersByTime(700); });
      expect(steps(container)).toEqual(['done', 'on', 'idle']);
      act(() => { jest.advanceTimersByTime(700); });
      expect(steps(container)).toEqual(['done', 'done', 'on']);
      act(() => { jest.advanceTimersByTime(700); });
      expect(steps(container)).toEqual(['done', 'done', 'done']);
      act(() => { jest.advanceTimersByTime(10000); });
      expect(steps(container)).toEqual(['done', 'done', 'done']);
    });

    test('W5: leaving the screen stops the timers', () => {
      const { unmount } = render(<WhatIsFursday active />);
      unmount();
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});
