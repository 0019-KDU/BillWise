import { all, get, run, Where } from '../db/query'
import { inTransaction } from '../db/client'
import { notFound } from '../errors'
import { audit } from './audit'
import type { Supplier, SupplierWithBalance } from '../../shared/types'
import type { SupplierData, SupplierListInput } from '../../shared/schemas'

const SELECT = `
SELECT s.id, s.name, s.contact_person AS contactPerson, s.phone, s.email, s.address,
       s.tax_reg_no AS taxRegNo, s.credit_days AS creditDays, s.is_active AS isActive,
       s.created_at AS createdAt, s.updated_at AS updatedAt, s.created_by AS createdBy,
       COALESCE(b.outstanding, 0) AS outstanding,
       COALESCE(b.overdue, 0) AS overdue,
       COALESCE(b.openBills, 0) AS openBills
FROM suppliers s
LEFT JOIN (
  SELECT supplier_id,
         SUM(balance) AS outstanding,
         SUM(CASE WHEN is_overdue = 1 THEN balance ELSE 0 END) AS overdue,
         COUNT(*) AS openBills
  FROM v_bills
  WHERE is_void = 0 AND balance > 0
  GROUP BY supplier_id
) b ON b.supplier_id = s.id`

const map = (r: SupplierWithBalance): SupplierWithBalance => ({
  ...r,
  isActive: Boolean(r.isActive)
})

export function listSuppliers(input: SupplierListInput = {}): SupplierWithBalance[] {
  const where = new Where()
    .when(!input?.includeInactive, 's.is_active = 1')
    .when(input?.search, `s.name LIKE @search ESCAPE '\\'`, {
      search: `%${(input?.search ?? '').replace(/[%_\\]/g, (c) => `\\${c}`)}%`
    })
  return all<SupplierWithBalance>(
    `${SELECT} ${where} ORDER BY s.name COLLATE NOCASE`,
    where.params
  ).map(map)
}

export function getSupplier(id: number): SupplierWithBalance {
  const row = get<SupplierWithBalance>(`${SELECT} WHERE s.id = @id`, { id })
  if (!row) throw notFound('Supplier')
  return map(row)
}

function plain(s: SupplierWithBalance): Supplier {
  return {
    id: s.id,
    name: s.name,
    contactPerson: s.contactPerson,
    phone: s.phone,
    email: s.email,
    address: s.address,
    taxRegNo: s.taxRegNo,
    creditDays: s.creditDays,
    isActive: s.isActive,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    createdBy: s.createdBy
  }
}

export function saveSupplier(input: SupplierData, userId: number): Supplier {
  return inTransaction(() => {
    const values = {
      name: input.name,
      contactPerson: input.contactPerson,
      phone: input.phone,
      email: input.email,
      address: input.address,
      taxRegNo: input.taxRegNo,
      creditDays: input.creditDays
    }
    if (input.id) {
      const before = plain(getSupplier(input.id))
      run(
        `UPDATE suppliers SET name = @name, contact_person = @contactPerson, phone = @phone, email = @email,
           address = @address, tax_reg_no = @taxRegNo, credit_days = @creditDays WHERE id = @id`,
        { ...values, id: input.id }
      )
      const after = plain(getSupplier(input.id))
      audit(userId, 'update', 'suppliers', input.id, before, after)
      return after
    }
    const { lastId } = run(
      `INSERT INTO suppliers (name, contact_person, phone, email, address, tax_reg_no, credit_days, created_by)
       VALUES (@name, @contactPerson, @phone, @email, @address, @taxRegNo, @creditDays, @userId)`,
      { ...values, userId }
    )
    const created = plain(getSupplier(lastId))
    audit(userId, 'create', 'suppliers', lastId, null, created)
    return created
  })
}

/** Deactivate hides a supplier from pickers without touching its history. */
export function setSupplierActive(id: number, isActive: boolean, userId: number): Supplier {
  return inTransaction(() => {
    const before = plain(getSupplier(id))
    run('UPDATE suppliers SET is_active = @active WHERE id = @id', { id, active: isActive ? 1 : 0 })
    const after = plain(getSupplier(id))
    audit(
      userId,
      'update',
      'suppliers',
      id,
      { isActive: before.isActive },
      { isActive: after.isActive }
    )
    return after
  })
}
