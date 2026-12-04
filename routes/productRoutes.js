const express = require('express');
const router = express.Router();
const Brand = require('../models/Brand');
const Category = require('../models/Category');
const {
  getAllProducts,
  getProductBySlug,
  createProduct,
  updateProduct,
  decreaseVariantStock,
  deleteProduct
} = require('../controllers/productController');
const { requireAdmin } = require('../middleware/adminAuth');

const toSlug = (text) =>
  String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');

// Lấy danh sách thương hiệu & danh mục cho dropdown Admin
router.get('/meta/options', async (req, res) => {
  try {
    const [brands, categories] = await Promise.all([
      Brand.find({}).sort({ name: 1 }),
      Category.find({}).sort({ name: 1 })
    ]);
    res.status(200).json({ success: true, data: { brands, categories } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Tạo thương hiệu chuẩn kèm quốc gia xuất xứ
router.post('/brands', async (req, res) => {
  try {
    const name = req.body.name?.trim();
    const country = req.body.country?.trim() || '';
    if (!name) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên thương hiệu' });
    }

    const slug = toSlug(name);
    let brand = await Brand.findOne({ slug });
    if (!brand) {
      brand = await Brand.create({ name, slug, country });
    } else if (country && brand.country !== country) {
      brand.country = country;
      await brand.save();
    }

    res.status(201).json({ success: true, data: brand });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Tạo danh mục chuẩn
router.post('/categories', async (req, res) => {
  try {
    const name = req.body.name?.trim();
    if (!name) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên danh mục' });
    }

    const slug = toSlug(name);
    let category = await Category.findOne({ slug });
    if (!category) {
      category = await Category.create({ name, slug });
    }

    res.status(201).json({ success: true, data: category });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get('/', getAllProducts);
router.get('/:slug', getProductBySlug);
router.post('/', createProduct);
router.patch('/:id', updateProduct);
router.patch('/:id/stock', decreaseVariantStock);
router.delete('/:id', deleteProduct);

module.exports = router;