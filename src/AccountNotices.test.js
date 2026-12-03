import { render, screen, fireEvent } from '@testing-library/react';
import { BlockedBanner, HostSuspendedScreen } from './AccountNotices';

test('a blocked person sees why and who to write to, and can hide the banner', () => {
  render(<BlockedBanner reason="Abusive messages to hosts" />);
  expect(screen.getByRole('alert')).toHaveTextContent('Your account is blocked');
  expect(screen.getByText('Abusive messages to hosts')).toBeInTheDocument();
  expect(screen.getByText('support@fursday.in')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a suspended host sees the reason instead of jobs, and can go back', () => {
  const onBack = jest.fn();
  render(<HostSuspendedScreen reason="Two parents reported late arrivals" onBack={onBack} />);
  expect(screen.getByText('Your host account is suspended')).toBeInTheDocument();
  expect(screen.getByText('Two parents reported late arrivals')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to pet parent view' }));
  expect(onBack).toHaveBeenCalled();
});
