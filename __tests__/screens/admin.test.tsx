import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderApp, settle } from '../support/render';
import { useGeneratedApi } from '../support/api';
import { me } from '../support/factories';

describe('admin home links', () => {
  it.each([
    ['Audit trail', '/audit'],
    ['Notifications', '/notifications'],
    ['Support performance', '/desk/metrics'],
  ])('“%s” opens %s', async (label, path) => {
    useGeneratedApi();
    await renderApp('/', { user: me('ADMIN') });
    await waitFor(() => expect(screen).toHavePathname('/home'));
    await settle();
    await fireEvent.press(await screen.findByText(label));
    await waitFor(() => expect(screen).toHavePathname(path));
  });
});
