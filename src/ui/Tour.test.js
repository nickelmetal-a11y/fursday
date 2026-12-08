import { render, screen, fireEvent } from '@testing-library/react';
import AppTour, { TourEntry } from './Tour';
import CareLevel from './CareLevel';
import ReferCard from './ReferCard';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

describe('tour', () => {
  test('a parent walks through six steps, back and forth, and finishes', () => {
    const onClose = jest.fn();
    render(<AppTour role="parent" onClose={onClose} />);
    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();
    expect(screen.getByText('Find care in a tap')).toBeInTheDocument();
    expect(screen.queryByText('Back')).toBeNull();
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByText('Compare hosts')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Back'));
    expect(screen.getByText('Find care in a tap')).toBeInTheDocument();
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('Next'));
    expect(screen.getByText('Pets, account and rewards')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Done'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('a host sees host steps, and can skip at any time', () => {
    const onClose = jest.fn();
    render(<AppTour role="host" onClose={onClose} />);
    expect(screen.getByText('Your Jobs screen')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Skip'));
    expect(onClose).toHaveBeenCalled();
  });

  test('the invitation shows once, opens the tour, and stays away after the tour or "Not now"', () => {
    const { unmount } = render(<TourEntry role="parent" userId="u1" />);
    expect(screen.getByText('New here? Take a one-minute tour')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Start tour'));
    expect(screen.getByRole('dialog', { name: 'Tour of Fursday' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Skip'));
    expect(screen.queryByText('New here? Take a one-minute tour')).toBeNull();
    unmount();

    render(<TourEntry role="parent" userId="u1" />);
    expect(screen.queryByText('New here? Take a one-minute tour')).toBeNull();

    render(<TourEntry role="host" userId="u1" />);
    fireEvent.click(screen.getByText('Not now'));
    expect(screen.queryByText('Start tour')).toBeNull();
  });
});

describe('care level strip', () => {
  test('shows the level for a host and opens the ladder on tap', () => {
    render(<CareLevel role="host" completed={30} onDark />);
    expect(screen.getByRole('button', { name: 'Care level: Silver' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Care level: Silver' }));
    const dialog = screen.getByRole('dialog', { name: 'Your care level' });
    expect(dialog).toHaveTextContent('Bronze');
    expect(dialog).toHaveTextContent('75+ completed jobs');
    expect(dialog).toHaveTextContent('45 more to reach Gold');
    fireEvent.click(screen.getByText('Close'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the top level says so', () => {
    render(<CareLevel role="parent" completed={20} />);
    fireEvent.click(screen.getByRole('button', { name: 'Care level: Champion' }));
    expect(screen.getByText(/top level/)).toBeInTheDocument();
  });
});

test('the refer card is a button that calls back', () => {
  const onClick = jest.fn();
  render(<ReferCard onClick={onClick} />);
  fireEvent.click(screen.getByRole('button'));
  expect(onClick).toHaveBeenCalled();
});
