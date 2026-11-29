const Order = require('../models/Order');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
require('../models/User');

// 1. CREATE: Đặt đơn hàng mới
const createOrder = async (req, res) => {
  try {
    const { userId, items, shippingAddress, paymentMethod, shippingFee = 0, note = '' } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Giỏ hàng trống, không thể đặt đơn' });
    }

    let subtotal = 0;
    const orderItemsSnapshot = [];

    for (const item of items) {
      const product = await Product.findOneAndUpdate(
        {
          _id: item.productId,
          variants: {
            $elemMatch: { sku: item.sku.toUpperCase(), stock: { $gte: item.quantity } }
          }
        },
        { $inc: { 'variants.$.stock': -item.quantity } },
        { new: true }
      );

      if (!product) {
        return res.status(400).json({
          success: false,
          message: `Sản phẩm (SKU: ${item.sku}) đã hết hàng hoặc không đủ số lượng`
        });
      }

      const variant = product.variants.find(v => v.sku === item.sku.toUpperCase());
      const unitPrice = variant.salePrice != null
        ? parseFloat(variant.salePrice.toString())
        : parseFloat(variant.price.toString());

      subtotal += unitPrice * item.quantity;

      orderItemsSnapshot.push({
        productId: product._id,
        productName: product.name,
        sku: variant.sku,
        attributes: variant.attributes || {},
        price: unitPrice,
        quantity: item.quantity
      });
    }

    const orderCode = `ORD-${Date.now()}`;
    const totalAmount = subtotal + Number(shippingFee);

    const newOrder = await Order.create({
      orderCode,
      userId,
      items: orderItemsSnapshot,
      shippingAddress,
      paymentMethod,
      shippingFee,
      totalAmount,
      note
    });

    res.status(201).json({
      success: true,
      message: 'Đặt hàng thành công!',
      data: newOrder
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: 'Lỗi khi tạo đơn hàng',
      error: error.message
    });
  }
};

// 2. READ: Lấy lịch sử đơn hàng của 1 khách hàng
const getOrdersByUser = async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.params.userId })
      .populate('userId', 'fullName phone email')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: orders.length,
      data: orders
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi lấy danh sách đơn hàng',
      error: error.message
    });
  }
};

// 3. THANH TOÁN TRỰC TIẾP TỪ GIỎ HÀNG (POST /api/orders/checkout)
const checkoutFromCart = async (req, res) => {
  try {
    const { userId, shippingAddress, paymentMethod = 'cod', shippingFee = 30000, note = '' } = req.body;

    const cart = await Cart.findOne({ userId });
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ success: false, message: 'Giỏ hàng đang trống, không thể thanh toán' });
    }

    let subtotal = 0;
    const orderItemsSnapshot = [];

    for (const item of cart.items) {
      const product = await Product.findOneAndUpdate(
        {
          _id: item.productId,
          variants: { $elemMatch: { sku: item.sku, stock: { $gte: item.quantity } } }
        },
        { $inc: { 'variants.$.stock': -item.quantity } },
        { new: true }
      );

      if (!product) {
        return res.status(400).json({
          success: false,
          message: `Sản phẩm (SKU: ${item.sku}) không đủ tồn kho để thanh toán`
        });
      }

      const variant = product.variants.find(v => v.sku === item.sku);
      const basePrice = variant.salePrice != null
        ? parseFloat(variant.salePrice.toString())
        : parseFloat(variant.price.toString());
      const stringingFee = item.stringingOption?.fee ? Number(item.stringingOption.fee) : 0;
      const finalUnitPrice = basePrice + stringingFee;

      subtotal += finalUnitPrice * item.quantity;

      orderItemsSnapshot.push({
        productId: product._id,
        productName: product.name,
        sku: variant.sku,
        attributes: variant.attributes || {},
        stringingOption: item.stringingOption || null,
        price: finalUnitPrice,
        quantity: item.quantity
      });
    }

    const newOrder = await Order.create({
      orderCode: `ORD-${Date.now()}`,
      userId,
      items: orderItemsSnapshot,
      shippingAddress,
      paymentMethod,
      shippingFee: Number(shippingFee),
      totalAmount: subtotal + Number(shippingFee),
      paymentStatus: paymentMethod === 'cod' ? 'unpaid' : 'pending',
      note
    });

    await Cart.findOneAndUpdate({ userId }, { $set: { items: [] } });

    res.status(201).json({
      success: true,
      message: 'Thanh toán và tạo đơn hàng thành công!',
      data: newOrder
    });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Lỗi thanh toán', error: error.message });
  }
};

// 4. LẤY CHI TIẾT 1 ĐƠN HÀNG (GET /api/orders/:orderId)
const getOrderById = async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId)
      .populate('userId', 'fullName phone email')
      .populate('items.productId', 'images slug');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
    }

    res.status(200).json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi lấy chi tiết đơn hàng', error: error.message });
  }
};

// 5. KHÁCH HỦY ĐƠN HÀNG & HOÀN TỒN KHO (PATCH /api/orders/:orderId/cancel)
const cancelOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
    }

    if (order.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Chỉ có thể hủy đơn hàng khi đang ở trạng thái Chờ xác nhận!'
      });
    }

    for (const item of order.items) {
      await Product.findOneAndUpdate(
        { _id: item.productId, 'variants.sku': item.sku },
        { $inc: { 'variants.$.stock': item.quantity } }
      );
    }

    order.status = 'cancelled';
    await order.save();

    res.status(200).json({
      success: true,
      message: 'Đã hủy đơn hàng và hoàn trả tồn kho thành công!',
      data: order
    });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Lỗi khi hủy đơn hàng', error: error.message });
  }
};

// 6. ADMIN: LẤY TOÀN BỘ ĐƠN HÀNG CỦA HỆ THỐNG (GET /api/orders/admin/all)
const getAllOrdersAdmin = async (req, res) => {
  try {
    const orders = await Order.find({})
      .populate('userId', 'fullName email phone')
      .populate('items.productId', 'images slug')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: orders.length,
      data: orders
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Lỗi lấy danh sách đơn hàng Admin', error: error.message });
  }
};

const ADMIN_ALLOWED_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipping'],
  shipping: ['delivered'],
  delivered: [],
  completed: [],
  cancelled: [],
  returned: []
};

// 7. ADMIN: CẬP NHẬT TRẠNG THÁI ĐƠN HÀNG (PATCH /api/orders/admin/:orderId/status)
const updateOrderStatusAdmin = async (req, res) => {
  try {
    const { status, paymentStatus } = req.body;
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
    }

    const prevStatus = order.status;

    if (status && status !== prevStatus) {
      const allowedNext = ADMIN_ALLOWED_TRANSITIONS[prevStatus] || [];
      if (!allowedNext.includes(status)) {
        return res.status(400).json({
          success: false,
          message: `Không thể chuyển trạng thái từ "${prevStatus}" sang "${status}"`
        });
      }
    }

    // Hoàn kho khi Admin hủy đơn từ trạng thái pending
    if (status === 'cancelled' && prevStatus === 'pending') {
      for (const item of order.items) {
        await Product.findOneAndUpdate(
          { _id: item.productId, 'variants.sku': item.sku },
          { $inc: { 'variants.$.stock': item.quantity } }
        );
      }
    }

    if (status) order.status = status;
    if (paymentStatus) {
      order.paymentStatus = paymentStatus;
    } else if (status === 'delivered' && order.paymentStatus !== 'paid') {
      order.paymentStatus = 'paid';
    }

    await order.save();
    res.status(200).json({
      success: true,
      message: 'Đã cập nhật trạng thái đơn hàng!',
      data: order
    });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Lỗi cập nhật trạng thái đơn', error: error.message });
  }
};

// 8. ADMIN: SỬA THÔNG TIN GIAO NHẬN (CHỈ KHI ĐƠN ĐANG PENDING)
const updateShippingInfoAdmin = async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });

    if (order.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Đơn hàng đã xác nhận hoặc đang giao, không thể chỉnh sửa thông tin giao nhận!'
      });
    }

    const { receiverName, phone, province, district, ward, street, note } = req.body;
    order.shippingAddress = {
      ...order.shippingAddress,
      receiverName: receiverName ?? order.shippingAddress.receiverName,
      phone: phone ?? order.shippingAddress.phone,
      province: province ?? order.shippingAddress.province,
      district: district ?? order.shippingAddress.district,
      ward: ward ?? order.shippingAddress.ward,
      street: street ?? order.shippingAddress.street
    };
    if (note !== undefined) order.note = note;

    await order.save();
    res.status(200).json({ success: true, message: 'Đã cập nhật thông tin giao nhận!', data: order });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Lỗi cập nhật địa chỉ', error: error.message });
  }
};

// 9. KHÁCH HÀNG: XÁC NHẬN ĐÃ NHẬN HÀNG HOẶC YÊU CẦU HOÀN/TRẢ (KHI ĐƠN DELIVERED)
const customerConfirmOrReturnOrder = async (req, res) => {
  try {
    const { action, reason } = req.body;
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });

    if (order.status !== 'delivered') {
      return res.status(400).json({
        success: false,
        message: 'Chỉ thực hiện được thao tác này khi đơn hàng đã giao thành công!'
      });
    }

    if (action === 'confirm') {
      order.status = 'completed';
    } else if (action === 'return') {
      order.status = 'returned';
      if (reason) order.note = `${order.note ? order.note + ' | ' : ''}[Khách hoàn hàng]: ${reason}`;
      for (const item of order.items) {
        await Product.findOneAndUpdate(
          { _id: item.productId, 'variants.sku': item.sku },
          { $inc: { 'variants.$.stock': item.quantity } }
        );
      }
    } else {
      return res.status(400).json({ success: false, message: 'Hành động không hợp lệ!' });
    }

    await order.save();
    res.status(200).json({
      success: true,
      message: action === 'confirm' ? 'Cảm ơn bạn đã xác nhận nhận hàng!' : 'Đã ghi nhận yêu cầu hoàn/trả hàng!',
      data: order
    });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Lỗi xử lý đơn hàng', error: error.message });
  }
};

module.exports = {
  createOrder,
  getOrdersByUser,
  checkoutFromCart,
  getOrderById,
  cancelOrder,
  getAllOrdersAdmin,
  updateOrderStatusAdmin,
  updateShippingInfoAdmin,
  customerConfirmOrReturnOrder
};