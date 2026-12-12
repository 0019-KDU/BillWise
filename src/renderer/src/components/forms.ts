import type { FormInstance } from 'antd'
import type { MessageInstance } from 'antd/es/message/interface'
import type { ZodError, ZodTypeAny } from 'zod'
import { ApiError, errorMessage } from '../api'
import { t, tMessage } from '../i18n'

/** Show a main-process error on the matching form field, or as a message. */
export function showFormError(form: FormInstance, err: unknown, message: MessageInstance): void {
  if (err instanceof ApiError && err.field && err.field in form.getFieldsValue(true)) {
    form.setFields([{ name: err.field, errors: [tMessage(err.message)] }])
    form.scrollToField(err.field)
  }
  message.error(errorMessage(err))
}

function setZodErrors(form: FormInstance, error: ZodError): void {
  const fields = error.issues.map((i) => ({
    name: i.path.map((p) => (typeof p === 'number' ? p : String(p))),
    errors: [tMessage(i.message)]
  }))
  form.setFields(fields)
}

/** Run the shared Zod schema on the client first, so users see the same rules before saving. */
export function checkWith(
  schema: ZodTypeAny,
  payload: unknown,
  form: FormInstance,
  message: MessageInstance
): boolean {
  const result = schema.safeParse(payload)
  if (result.success) return true
  setZodErrors(form, result.error)
  const first = result.error.issues[0]?.message
  message.error(first ? tMessage(first) : t('Please check the form.'))
  return false
}
