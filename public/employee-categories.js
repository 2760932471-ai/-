export const employeeCategories = [
  { id: 'after-sales', label: '售后服务' },
  { id: 'commerce', label: '商品经营' },
  { id: 'members', label: '会员服务' },
  { id: 'supply', label: '供应协作' },
  { id: 'other', label: '其他岗位' }
];

const commerceRoles = new Set([
  'merchandise', 'creative', 'profit', 'research', 'selection', 'growth', 'campaign', 'analysis'
]);

export function employeeCategory(employee) {
  if (employeeCategories.some(category => category.id === employee.department)) return employee.department;
  if (employee.id === 'product' || employee.id === 'insight') return 'commerce';

  const role = employee.roleId;
  const position = [employee.name, employee.profile?.position].filter(Boolean).join(' ');
  if (!role || ['custom', 'service', 'growth'].includes(role)) {
    if (/会员|客户运营|客户分层|客户回访|私域运营/.test(position)) return 'members';
    if (/售后|客服分诊|退换货/.test(position)) return 'after-sales';
    if (/供应|采购|仓储|补货/.test(position)) return 'supply';
    if (/商品|选品|电商运营/.test(position)) return 'commerce';
  }
  if (role === 'service') return 'after-sales';
  if (role === 'supply') return 'supply';
  return commerceRoles.has(role) ? 'commerce' : 'other';
}

export const selectionOwnerId='flow-muyaju-selection';
export const selectionOwnerName='慕雅居选品负责人';
