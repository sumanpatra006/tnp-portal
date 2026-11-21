import type { Company, CompanyContact } from '@tnp/db';
import type { CompanyContactDto, CompanyDto, CompanyListItem } from '@tnp/shared';

export const toContact = (row: CompanyContact): CompanyContactDto => ({
  id: row.id,
  name: row.name,
  designation: row.designation,
  email: row.email,
  phone: row.phone,
  isPrimary: row.isPrimary,
});

export const toCompany = (row: Company & { contacts: CompanyContact[] }): CompanyDto => ({
  id: row.id,
  name: row.name,
  industry: row.industry,
  website: row.website,
  description: row.description,
  notes: row.notes,
  contacts: row.contacts.map(toContact),
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export const toCompanyListItem = (
  row: Company & { contacts: CompanyContact[]; _count: { contacts: number } },
): CompanyListItem => ({
  id: row.id,
  name: row.name,
  industry: row.industry,
  website: row.website,
  contactCount: row._count.contacts,
  primaryContact: row.contacts[0] ? toContact(row.contacts[0]) : null,
  updatedAt: row.updatedAt.toISOString(),
});
