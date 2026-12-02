import { byRole, Spectator, createComponentFactory } from '@ngneat/spectator/jest';
import { MobileBackButtonComponent } from './mobile-back-button.component';

describe('MobileBackButtonComponent', () => {
  let spectator: Spectator<MobileBackButtonComponent>;
  const createComponent = createComponentFactory({
    component: MobileBackButtonComponent,
  });

  beforeEach(() => {
    spectator = createComponent();
  });

  it('should render a button with the correct classes and attributes', () => {
    const button = spectator.query('#mobile-back-button');
    expect(button).toBeTruthy();
    expect(button).toHaveAttribute('tabindex', '0');
  });

  it('names the inner button Back, not after its icon', () => {
    expect(spectator.query(byRole('button', { name: 'Back' }))).toExist();
  });

  it('should emit closed when the button is clicked', () => {
    const onCloseSpy = jest.spyOn(spectator.component.closed, 'emit');
    spectator.click('#mobile-back-button');
    expect(onCloseSpy).toHaveBeenCalled();
  });

  it('should emit closed when the Enter key is pressed', () => {
    const onCloseSpy = jest.spyOn(spectator.component.closed, 'emit');
    spectator.dispatchKeyboardEvent('#mobile-back-button', 'keydown', 'Enter');
    expect(onCloseSpy).toHaveBeenCalled();
  });
});
