import { app, shell } from 'electron'
import { z } from 'zod'
import { action, route, type RouteMap } from '../router'
import { touchSession } from '../../session'
import { databasePath } from '../../db/client'
import { SCHEMA_VERSION } from '../../db/migrations'
import * as users from '../../services/users'
import * as settings from '../../services/settings'
import * as backup from '../../services/backup'
import { listAudit } from '../../services/audit'
import { log, logsFolder } from '../../logger'
import { mkdirSync } from 'fs'
import { pickFile, storePickedFile, removeStoredFile, dataFolder } from '../../services/files'
import * as S from '../../../shared/schemas'
import type {
  AuditApi,
  AuthApi,
  BackupApi,
  FilesApi,
  SettingsApi,
  SystemApi,
  UpdatesApi,
  UsersApi
} from '../../../shared/api'
import { LANGUAGES } from '../../../shared/i18n'
import { setMainLanguage } from '../../language'
import { checkForUpdates, installUpdateNow, updateStatus } from '../../updater'

export const authRoutes: RouteMap<AuthApi> = {
  status: action('public', () => users.authStatus()),
  setupOwner: route('public', S.setupOwnerInput, (input) => users.setupOwner(input)),
  login: route('public', S.loginInput, (input) => users.login(input)),
  logout: action('public', () => users.logout()),
  changePin: route('user', S.changePinInput, (input, ctx) => users.changePin(input, ctx.user)),
  touch: action('user', () => touchSession())
}

export const usersRoutes: RouteMap<UsersApi> = {
  list: action('owner', () => users.listUsers()),
  create: route('owner', S.userCreateInput, (input, ctx) => users.createUser(input, ctx.user)),
  update: route('owner', S.userUpdateInput, (input, ctx) => users.updateUser(input, ctx.user))
}

export const settingsRoutes: RouteMap<SettingsApi> = {
  get: action('user', () => settings.getSettings()),
  update: route('owner', S.settingsInput, (input, ctx) =>
    settings.updateSettings(input, ctx.user.id)
  ),
  setLogo: route('owner', z.object({ token: z.string().max(100).nullable() }), (input, ctx) => {
    const before = settings.getSettings().logoPath
    const logoPath = input.token ? storePickedFile(input.token, 'logo') : null
    settings.setSetting('logoPath', logoPath, ctx.user.id)
    if (before && before !== logoPath) removeStoredFile(before)
    return settings.getSettings()
  }),
  logoDataUrl: action('user', () => settings.logoDataUrl()),
  taxRates: action('user', () => settings.listTaxRates()),
  saveTaxRate: route('owner', S.taxRateInput, (input, ctx) =>
    settings.saveTaxRate(input, ctx.user.id)
  ),
  deleteTaxRate: route('owner', S.idInput, (input, ctx) =>
    settings.deleteTaxRate(input.id, ctx.user.id)
  ),
  rateOn: route('user', S.dateInput, (input) => settings.taxRateOn(input.date)),
  categories: route(
    'user',
    z.object({ includeInactive: z.boolean().optional() }).optional(),
    (input) => settings.listCategories(input?.includeInactive)
  ),
  saveCategory: route('owner', S.categoryInput, (input, ctx) =>
    settings.saveCategory(input, ctx.user.id)
  )
}

export const backupRoutes: RouteMap<BackupApi> = {
  status: action('owner', () => backup.backupStatus()),
  chooseFolder: action('owner', (ctx) => backup.chooseBackupFolder(ctx.sender, ctx.user.id)),
  backupNow: action('owner', (ctx) => backup.backupNow(ctx.user.id)),
  restore: action('owner', (ctx) => backup.restoreFromBackup(ctx.sender, ctx.user.id))
}

export const auditRoutes: RouteMap<AuditApi> = {
  list: route('owner', S.auditListInput, (input) => listAudit(input))
}

export const filesRoutes: RouteMap<FilesApi> = {
  pick: route('user', z.object({ kind: z.enum(['document', 'image']) }), (input, ctx) =>
    pickFile(ctx.sender, input.kind)
  )
}

export const systemRoutes: RouteMap<SystemApi> = {
  info: action('user', () => ({
    version: app.getVersion(),
    schemaVersion: SCHEMA_VERSION,
    databasePath: databasePath(),
    dataFolder: dataFolder()
  })),
  openDataFolder: action('owner', async () => {
    await shell.openPath(dataFolder())
  }),
  setLanguage: route('public', z.object({ language: z.enum(LANGUAGES) }), (input) =>
    setMainLanguage(input.language)
  ),
  openLogsFolder: action('owner', async () => {
    mkdirSync(logsFolder(), { recursive: true })
    log.info('Logs folder opened by the owner')
    await shell.openPath(logsFolder())
  })
}

export const updatesRoutes: RouteMap<UpdatesApi> = {
  // Public: the status only says whether a new version is ready, and restarting to
  // install it runs the normal close (with its backup), so the sign-in screen may use them.
  status: action('public', () => updateStatus()),
  check: action('owner', () => checkForUpdates()),
  installNow: action('public', () => installUpdateNow())
}
