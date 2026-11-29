const express = require('express');
const router = express.Router();
const {
  createOrder,
  getOrdersByUser,
  checkoutFromCart,
  getOrderById,
  cancelOrder,
  getAllOrdersAdmin,
  updateOrderStatusAdmin,
  updateShippingInfoAdmin,
  customerConfirmOrReturnOrder
} = require('../controllers/orderController');
const { requireAdmin } = require('../middleware/adminAuth');

// 1. Các route tĩnh & Admin đặt lên trên
router.post('/', createOrder);                   // POST  /api/orders
router.post('/checkout', checkoutFromCart);      // POST  /api/orders/checkout
router.get('/user/:userId', getOrdersByUser);    // GET   /api/orders/user/:userId
router.get('/admin/all', requireAdmin, getAllOrdersAdmin);

// 2. Các route có tham số động :orderId đặt bên dưới
router.patch('/admin/:orderId/status', requireAdmin, updateOrderStatusAdmin);
router.patch('/admin/:orderId/shipping', requireAdmin, updateShippingInfoAdmin);
router.patch('/:orderId/cancel', cancelOrder);   // PATCH /api/orders/:orderId/cancel
router.patch('/:orderId/customer-action', customerConfirmOrReturnOrder);
router.get('/:orderId', getOrderById);           // GET   /api/orders/:orderId

module.exports = router;