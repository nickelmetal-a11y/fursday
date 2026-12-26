import React from 'react';
import { render, screen } from '@testing-library/react';
import SocialLinks from './SocialLinks';
import LoginScreen from '../LoginScreen';

describe('SocialLinks', () => {
  test('shows the Instagram link, opening in a new tab', () => {
    render(<SocialLinks />);
    const link = screen.getByRole('link', { name: 'Fursday on Instagram' });
    expect(link).toHaveAttribute('href', 'https://www.instagram.com/fursday4u/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  test('hides Facebook until its address is set', () => {
    render(<SocialLinks />);
    expect(screen.queryByRole('link', { name: 'Fursday on Facebook' })).toBeNull();
  });

  test('is on the sign-in screen', () => {
    render(<LoginScreen />);
    expect(screen.getByRole('link', { name: 'Fursday on Instagram' })).toBeInTheDocument();
  });
});
