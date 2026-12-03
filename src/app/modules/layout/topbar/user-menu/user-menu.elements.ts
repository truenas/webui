import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { UiSearchableElement } from 'app/modules/global-search/interfaces/ui-searchable-element.interface';

export const userMenuElements = {
  hierarchy: [T('Toolbar'), T('User Menu')],
  synonyms: [T('Toolbar'), T('Settings Menu'), T('Account')],
  triggerAnchor: 'user-menu',
  elements: {
    userMenu: {
      anchor: 'user-menu',
    },
    changePassword: {
      hierarchy: [T('Change Password')],
      synonyms: [
        T('Update Password'),
        T('Set new password'),
        T('Reset password'),
        T('New password'),
        T('User password'),
      ],
    },
    preferences: {
      hierarchy: [T('Preferences')],
      synonyms: [
        T('Session Timeout'), T('Token Lifetime'), T('Theme'),
        T('Language'), T('Date Format'), T('Time Format'),
      ],
    },
    guide: {
      hierarchy: [T('Guide')],
    },
    myApiKeys: {
      hierarchy: [T('My API Keys')],
      synonyms: [T('API Keys')],
    },
    logOut: {
      hierarchy: [T('Log Out')],
      synonyms: [T('Sign Out'), T('Logout'), T('Logoff'), T('End session'), T('Exit'), T('Drop session')],
    },
  },
} satisfies UiSearchableElement;
