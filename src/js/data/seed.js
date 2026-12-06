/* ============================================================
   البيانات التأسيسية — أبو عزام
   ٢٤ صنف، ٦ أقسام، ٣ موردين، ٤ فواتير مبيعات (٣ مدفوعة + ١ معلقة)،
   فاتورتين مشتريات، ٣ مصروفات، وكل حركة مخزون مسجلة.
   الكميات النهائية بعد كل الحركات = الأرقام المطلوبة بالظبط.
   ============================================================ */

import { uid } from '../core/ids.js';
import { addDays, addMonths, round } from '../core/format.js';
import { defaultSettings } from '../core/state.js';

const CATEGORY_NAMES = [
  'ألبان وأجبان',
  'بقالة جافة',
  'مشروبات وعصائر',
  'منظفات وعناية',
  'مجمدات ولحوم',
  'مخبوزات وحلويات',
];

/** [باركود، الاسم، رقم القسم، سعر الشراء، سعر البيع، الكمية الحالية، حد الطلب الأدنى، الصلاحية] */
const PRODUCT_ROWS = [
  ['6221001001', 'لبن جهينة كامل الدسم 1 لتر', 0, 36, 42, 45, 15, { months: 5 }],
  ['6221001002', 'جبنة دومتي فيتا 500 جم', 0, 32, 38, 8, 10, { months: 4 }],
  ['6221001003', 'زبادي المراعي طبيعي 105 جم', 0, 6.5, 8, 30, 12, { days: 10 }],
  ['6221001004', 'جبنة شيدر مستوردة 250 جم', 0, 65, 80, 12, 5, { days: 18 }],

  ['6222002001', 'أرز الساعة مصري فاخر 1 كجم', 1, 27, 32, 80, 20, { months: 12 }],
  ['6222002002', 'مكرونة الملكة قلم 400 جم', 1, 11, 14, 60, 15, { months: 12 }],
  ['6222002003', 'زيت كريستال ذرة 1.6 لتر', 1, 135, 155, 6, 10, { months: 10 }],
  ['6222002004', 'سكر الأسرة أبيض 1 كجم', 1, 28, 33, 100, 25, { months: 24 }],
  ['6222002005', 'تونة صن شاين قطع 185 جم', 1, 48, 58, 24, 8, { months: 18 }],
  ['6222002006', 'صلصة هاينز برطمان 360 جم', 1, 22, 27, 18, 6, { months: 8 }],

  ['6223003001', 'شاي العروسة ناعم 250 جم', 2, 46, 54, 35, 10, { months: 12 }],
  ['6223003002', 'نسكافيه كلاسيك برطمان 100 جم', 2, 110, 130, 4, 8, { months: 12 }],
  ['6223003003', 'عصير بيتي تروبيكانا مانجو 1 لتر', 2, 21, 26, 28, 10, { days: 20 }],
  ['6223003004', 'مياه معدنية نستله 1.5 لتر', 2, 6, 9, 90, 24, { months: 12 }],

  ['6224004001', 'مسحوق أريال أوتوماتيك 2.5 كجم', 3, 165, 190, 15, 5, { months: 24 }],
  ['6224004002', 'سائل أطباق فيري ليمون 1 لتر', 3, 45, 55, 3, 8, { months: 24 }],
  ['6224004003', 'مناديل سحب فاين 550 منديل', 3, 28, 35, 40, 12, { months: 36 }],
  ['6224004004', 'صابون دوف بالكريمة 135 جم', 3, 32, 40, 22, 6, { months: 24 }],

  ['6225005001', 'بانيه أطياب دجاج 1 كجم', 4, 145, 170, 14, 5, { months: 3 }],
  ['6225005002', 'برجر حلواني بقري 1 كجم', 4, 155, 185, 10, 4, { months: 4 }],
  ['6225005003', 'بطاطس فارم فريتس 2.5 كجم', 4, 115, 135, 2, 6, { months: 5 }],

  ['6226006001', 'توست ريتش بيك أبيض', 5, 24, 30, 10, 5, { days: 5 }],
  ['6226006002', 'شوكولاتة كادبوري ديري ميلك 90 جم', 5, 38, 46, 25, 10, { months: 6 }],
  ['6226006003', 'بسكويت أولكر شاي 12 قطعة', 5, 18, 23, 30, 10, { months: 7 }],
];

const SUPPLIER_ROWS = [
  { name: 'شركة المتحدة للتوزيع الغذائي', phone: '01001234567', notes: 'بقالة ومشروبات — توريد أسبوعي' },
  { name: 'مؤسسة النور للألبان والمجمدات', phone: '01122334455', notes: 'ألبان ومجمدات — توريد يومين في الأسبوع' },
  { name: 'شركة الفتح للمنظفات والورقيات', phone: '01098765432', notes: 'منظفات وورقيات — دفع فوري' },
];

/** فواتير المشتريات: [باركود، كمية] — بسعر شراء الصنف نفسه عشان متوسط التكلفة ميتغيرش. */
const PURCHASE_ROWS = [
  {
    supplier: 0, day: -1, hour: 9, paid: 0,
    lines: [['6222002001', 40], ['6222002002', 34], ['6222002004', 40], ['6222002005', 20], ['6223003001', 21]],
  },
  {
    supplier: 1, day: -1, hour: 10, paid: 0,
    lines: [['6221001001', 20], ['6221001002', 8], ['6221001004', 12], ['6225005001', 2], ['6225005003', 1], ['6221001003', 6]],
  },
];

const SALE_ROWS = [
  { day: -1, hour: 11, method: 'cash', discount: 0, lines: [['6221001001', 6], ['6222002001', 4], ['6222002004', 4], ['6223003001', 3], ['6222002003', 2]] },
  { day: -1, hour: 18, method: 'visa', discount: 0, lines: [['6224004001', 3], ['6224004002', 2], ['6224004003', 3], ['6224004004', 2], ['6223003004', 12], ['6223003002', 1], ['6222002006', 2]] },
  { day: 0, hour: 12, method: 'cash', discount: 8, lines: [['6223003004', 12], ['6223003003', 3], ['6226006001', 2], ['6226006002', 3], ['6222002001', 2], ['6225005001', 2], ['6225005002', 2], ['6225005003', 1], ['6221001003', 5], ['6221001004', 2]] },
  { day: 0, hour: 14, method: null, held: true, discount: 0, lines: [['6225005001', 1], ['6225005002', 1], ['6225005003', 1]] },
];

const EXPENSE_ROWS = [
  { day: -1, hour: 12, type: 'كهرباء', amount: 350, note: 'فاتورة كهرباء المحل' },
  { day: -1, hour: 16, type: 'أكياس تغليف', amount: 120, note: 'أكياس وشنط كاشير' },
  { day: 0, hour: 9, type: 'نثريات', amount: 75, note: 'مصاريف متنوعة' },
];

function at(dayOffset, hour, minute = 0) {
  const date = addDays(new Date(), dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function expiryFrom(spec) {
  if (!spec) return null;
  const base = new Date();
  const date = spec.months ? addMonths(base, spec.months) : addDays(base, spec.days || 0);
  date.setHours(12, 0, 0, 0);
  return date.toISOString();
}

export function buildSeedState() {
  const categories = CATEGORY_NAMES.map((name, index) => ({ id: `cat-${index + 1}`, name }));

  const products = PRODUCT_ROWS.map((row, index) => {
    const [barcode, name, categoryIndex, cost, price, , minQty, expiry] = row;
    return {
      id: `prd-${index + 1}`,
      barcode,
      name,
      categoryId: categories[categoryIndex].id,
      unit: 'قطعة',
      cost,
      price,
      minQty,
      expiryDate: expiryFrom(expiry),
      createdAt: new Date().toISOString(),
      active: true,
    };
  });

  const byBarcode = new Map(products.map((product) => [product.barcode, product]));
  const targetQty = new Map(PRODUCT_ROWS.map((row) => [row[0], row[5]]));
  const stockMovements = [];
  const sales = [];
  const purchases = [];
  const expenses = [];
  const supplierPayments = [];

  const pushMovement = (movement) => stockMovements.push({ id: uid('mov'), ...movement });
  const netFromInvoices = new Map();

  // ---------- فواتير المشتريات ----------
  const settings = defaultSettings();
  settings.invoiceSeq = 0;
  settings.purchaseSeq = 0;

  PURCHASE_ROWS.forEach((row, index) => {
    settings.purchaseSeq += 1;
    const datetime = at(row.day, row.hour).toISOString();
    const lines = row.lines.map(([barcode, qty]) => {
      const product = byBarcode.get(barcode);
      netFromInvoices.set(barcode, (netFromInvoices.get(barcode) || 0) + qty);
      return {
        productId: product.id,
        name: product.name,
        barcode,
        qty,
        cost: product.cost,
        expiryDate: product.expiryDate,
      };
    });
    const total = round(lines.reduce((sum, line) => sum + line.qty * line.cost, 0));
    const purchase = {
      id: `pur-${index + 1}`,
      number: `PUR-${String(settings.purchaseSeq).padStart(4, '0')}`,
      datetime,
      supplierId: `sup-${row.supplier + 1}`,
      lines,
      total,
      paid: row.paid,
      due: round(total - row.paid),
      notes: '',
    };
    purchases.push(purchase);
    for (const line of lines) {
      pushMovement({
        datetime,
        productId: line.productId,
        type: 'purchase',
        qty: line.qty,
        unitCost: line.cost,
        refType: 'purchase',
        refId: purchase.id,
        note: purchase.number,
      });
    }
  });

  // ---------- فواتير المبيعات ----------
  SALE_ROWS.forEach((row, index) => {
    const datetime = at(row.day, row.hour, index * 3).toISOString();
    const lines = row.lines.map(([barcode, qty]) => {
      const product = byBarcode.get(barcode);
      netFromInvoices.set(barcode, (netFromInvoices.get(barcode) || 0) - (row.held ? 0 : qty));
      return {
        productId: product.id,
        name: product.name,
        barcode,
        qty,
        price: product.price,
        cost: product.cost,
        discount: 0,
      };
    });
    const subtotal = round(lines.reduce((sum, line) => sum + line.qty * line.price, 0));
    const discount = row.discount || 0;
    const total = round(subtotal - discount);
    let number = null;
    if (!row.held) {
      settings.invoiceSeq += 1;
      number = `INV-${String(settings.invoiceSeq).padStart(4, '0')}`;
    }
    const sale = {
      id: `sale-${index + 1}`,
      number,
      datetime,
      lines,
      subtotal,
      discount,
      total,
      paymentMethod: row.method,
      paid: row.held ? 0 : total,
      change: 0,
      status: row.held ? 'held' : 'paid',
      cashier: '',
      note: row.held ? 'فاتورة معلقة' : '',
    };
    sales.push(sale);
    if (row.held) return;
    for (const line of lines) {
      pushMovement({
        datetime,
        productId: line.productId,
        type: 'sale',
        qty: -line.qty,
        unitCost: line.cost,
        refType: 'sale',
        refId: sale.id,
        note: number,
      });
    }
  });

  // ---------- الأرصدة الافتتاحية ----------
  const openingDatetime = at(-1, 8).toISOString();
  for (const product of products) {
    const target = targetQty.get(product.barcode);
    const net = netFromInvoices.get(product.barcode) || 0;
    const opening = round(target - net);
    if (opening !== 0) {
      pushMovement({
        datetime: openingDatetime,
        productId: product.id,
        type: 'opening',
        qty: opening,
        unitCost: product.cost,
        refType: 'seed',
        refId: null,
        note: 'رصيد افتتاحي',
      });
    }
  }

  // ---------- المصروفات ----------
  EXPENSE_ROWS.forEach((row, index) => {
    expenses.push({
      id: `exp-${index + 1}`,
      datetime: at(row.day, row.hour).toISOString(),
      type: row.type,
      amount: row.amount,
      note: row.note,
    });
  });

  // ---------- ترتيب الحركات زمنيًا ----------
  stockMovements.sort((a, b) => new Date(a.datetime) - new Date(b.datetime));

  return {
    meta: {
      version: 1,
      seeded: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    settings,
    categories,
    products,
    suppliers: SUPPLIER_ROWS.map((row, index) => ({ id: `sup-${index + 1}`, ...row })),
    supplierPayments,
    purchases,
    sales,
    returns: [],
    customers: [],
    customerPayments: [],
    expenses,
    stockMovements,
  };
}
