import { relations } from 'drizzle-orm';
import * as s from './schema.ts';

export const usersRelations = relations(s.users, ({ many, one }) => ({
  sessions: many(s.sessions),
  accounts: many(s.accounts),
  userRoles: many(s.userRoles),
  driverProfile: one(s.drivers, { fields: [s.users.id], references: [s.drivers.userId] }),
  notifications: many(s.notifications),
}));

export const rolesRelations = relations(s.roles, ({ many }) => ({
  rolePermissions: many(s.rolePermissions),
  userRoles: many(s.userRoles),
}));

export const permissionsRelations = relations(s.permissions, ({ many }) => ({
  rolePermissions: many(s.rolePermissions),
}));

export const rolePermissionsRelations = relations(s.rolePermissions, ({ one }) => ({
  role: one(s.roles, { fields: [s.rolePermissions.roleId], references: [s.roles.id] }),
  permission: one(s.permissions, {
    fields: [s.rolePermissions.permissionId],
    references: [s.permissions.id],
  }),
}));

export const userRolesRelations = relations(s.userRoles, ({ one }) => ({
  user: one(s.users, { fields: [s.userRoles.userId], references: [s.users.id] }),
  role: one(s.roles, { fields: [s.userRoles.roleId], references: [s.roles.id] }),
  company: one(s.companies, { fields: [s.userRoles.companyId], references: [s.companies.id] }),
  driver: one(s.drivers, { fields: [s.userRoles.driverId], references: [s.drivers.id] }),
}));

export const companiesRelations = relations(s.companies, ({ many }) => ({
  clients: many(s.clients),
  drivers: many(s.drivers),
  vehicles: many(s.vehicles),
  routes: many(s.routes),
  shifts: many(s.shifts),
  financialRules: many(s.effectiveDatedFinancialRules),
  dailyWorkRecords: many(s.dailyWorkRecords),
  periodClosures: many(s.periodClosures),
}));

export const driversRelations = relations(s.drivers, ({ one, many }) => ({
  company: one(s.companies, { fields: [s.drivers.companyId], references: [s.companies.id] }),
  user: one(s.users, { fields: [s.drivers.userId], references: [s.users.id] }),
  vehicleAssignments: many(s.vehicleAssignments),
  dailyWorkRecords: many(s.dailyWorkRecords),
  incomeEntries: many(s.incomeEntries),
  expenseEntries: many(s.expenseEntries),
  codTransactions: many(s.codTransactions),
  debts: many(s.debts),
  deductions: many(s.deductions),
  trafficFines: many(s.trafficFines),
}));

export const vehiclesRelations = relations(s.vehicles, ({ one, many }) => ({
  company: one(s.companies, { fields: [s.vehicles.companyId], references: [s.companies.id] }),
  assignments: many(s.vehicleAssignments),
  maintenanceSchedules: many(s.maintenanceSchedules),
  maintenanceRecords: many(s.maintenanceRecords),
  fuelEntries: many(s.fuelEntries),
  trafficFines: many(s.trafficFines),
}));

export const vehicleAssignmentsRelations = relations(s.vehicleAssignments, ({ one }) => ({
  vehicle: one(s.vehicles, { fields: [s.vehicleAssignments.vehicleId], references: [s.vehicles.id] }),
  driver: one(s.drivers, { fields: [s.vehicleAssignments.driverId], references: [s.drivers.id] }),
}));

export const financialRulesRelations = relations(s.effectiveDatedFinancialRules, ({ one, many }) => ({
  company: one(s.companies, { fields: [s.effectiveDatedFinancialRules.companyId], references: [s.companies.id] }),
  client: one(s.clients, { fields: [s.effectiveDatedFinancialRules.clientId], references: [s.clients.id] }),
  tiers: many(s.commissionRules),
  dailyWorkRecords: many(s.dailyWorkRecords),
}));

export const commissionRulesRelations = relations(s.commissionRules, ({ one }) => ({
  financialRule: one(s.effectiveDatedFinancialRules, {
    fields: [s.commissionRules.financialRuleId],
    references: [s.effectiveDatedFinancialRules.id],
  }),
}));

export const dailyWorkRecordsRelations = relations(s.dailyWorkRecords, ({ one, many }) => ({
  company: one(s.companies, { fields: [s.dailyWorkRecords.companyId], references: [s.companies.id] }),
  driver: one(s.drivers, { fields: [s.dailyWorkRecords.driverId], references: [s.drivers.id] }),
  client: one(s.clients, { fields: [s.dailyWorkRecords.clientId], references: [s.clients.id] }),
  vehicle: one(s.vehicles, { fields: [s.dailyWorkRecords.vehicleId], references: [s.vehicles.id] }),
  route: one(s.routes, { fields: [s.dailyWorkRecords.routeId], references: [s.routes.id] }),
  shift: one(s.shifts, { fields: [s.dailyWorkRecords.shiftId], references: [s.shifts.id] }),
  rule: one(s.effectiveDatedFinancialRules, {
    fields: [s.dailyWorkRecords.ruleId],
    references: [s.effectiveDatedFinancialRules.id],
  }),
  deliveryMetrics: one(s.deliveryMetrics, {
    fields: [s.dailyWorkRecords.id],
    references: [s.deliveryMetrics.dailyWorkRecordId],
  }),
  incomeEntries: many(s.incomeEntries),
  expenseEntries: many(s.expenseEntries),
  codTransactions: many(s.codTransactions),
  deductions: many(s.deductions),
}));

export const deliveryMetricsRelations = relations(s.deliveryMetrics, ({ one }) => ({
  dailyWorkRecord: one(s.dailyWorkRecords, {
    fields: [s.deliveryMetrics.dailyWorkRecordId],
    references: [s.dailyWorkRecords.id],
  }),
}));

export const incomeEntriesRelations = relations(s.incomeEntries, ({ one }) => ({
  driver: one(s.drivers, { fields: [s.incomeEntries.driverId], references: [s.drivers.id] }),
  dailyWorkRecord: one(s.dailyWorkRecords, {
    fields: [s.incomeEntries.dailyWorkRecordId],
    references: [s.dailyWorkRecords.id],
  }),
  commissionStatement: one(s.commissionStatements, {
    fields: [s.incomeEntries.commissionStatementId],
    references: [s.commissionStatements.id],
  }),
}));

export const expenseEntriesRelations = relations(s.expenseEntries, ({ one }) => ({
  driver: one(s.drivers, { fields: [s.expenseEntries.driverId], references: [s.drivers.id] }),
  vehicle: one(s.vehicles, { fields: [s.expenseEntries.vehicleId], references: [s.vehicles.id] }),
  category: one(s.expenseCategories, {
    fields: [s.expenseEntries.categoryId],
    references: [s.expenseCategories.id],
  }),
  dailyWorkRecord: one(s.dailyWorkRecords, {
    fields: [s.expenseEntries.dailyWorkRecordId],
    references: [s.dailyWorkRecords.id],
  }),
  fuelEntry: one(s.fuelEntries, {
    fields: [s.expenseEntries.id],
    references: [s.fuelEntries.expenseEntryId],
  }),
}));

export const codTransactionsRelations = relations(s.codTransactions, ({ one }) => ({
  driver: one(s.drivers, { fields: [s.codTransactions.driverId], references: [s.drivers.id] }),
  dailyWorkRecord: one(s.dailyWorkRecords, {
    fields: [s.codTransactions.dailyWorkRecordId],
    references: [s.dailyWorkRecords.id],
  }),
}));

export const debtsRelations = relations(s.debts, ({ one, many }) => ({
  driver: one(s.drivers, { fields: [s.debts.driverId], references: [s.drivers.id] }),
  transactions: many(s.debtTransactions),
}));

export const debtTransactionsRelations = relations(s.debtTransactions, ({ one }) => ({
  debt: one(s.debts, { fields: [s.debtTransactions.debtId], references: [s.debts.id] }),
}));

export const importsRelations = relations(s.imports, ({ many }) => ({
  rows: many(s.importRows),
}));

export const importRowsRelations = relations(s.importRows, ({ one }) => ({
  importBatch: one(s.imports, { fields: [s.importRows.importId], references: [s.imports.id] }),
}));


