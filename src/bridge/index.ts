/** Public accounting bridge API. */
export {
  exportGlRemittance,
  exportGlSalesInvoice,
  exportGlUseTaxAccrual,
  GL_CASH,
  GL_LOCAL_SALES_TAX_PAYABLE,
  GL_STATE_SALES_TAX_PAYABLE,
  GL_USE_TAX_PAYABLE,
  GL_VENDOR_COMP_INCOME,
} from './gl.ts';
export type { AccountingAje, AjeLine } from './gl.ts';
