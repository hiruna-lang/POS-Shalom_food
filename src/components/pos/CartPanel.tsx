import React, { useEffect, useRef, useState } from 'react';
import { usePos } from '../../context/PosContext';
import { Trash2, Plus, Minus, Utensils, ShoppingBag, CreditCard, Edit3 } from 'lucide-react';
import { PaymentModal } from './PaymentModal';
import { SaleCompleteModal } from './SaleCompleteModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { TableSelectorModal } from './TableSelectorModal';
import { formatLkr } from '../../utils/billing';
import { CartItem, Order } from '../../types/pos';

export const CartPanel: React.FC<{ onEdit: (item: CartItem) => void }> = ({ onEdit }) => {
  const {
    orderType,
    setOrderType,
    customerName,
    customerPhone,
    cart,
    updateCartQuantity,
    removeFromCart,
    orders,
    selectedTable,
    setSelectedTable,
    clearCart,
    subtotal,
    grandTotal,
    pendingPaymentOrder,
  } = usePos();

  const previousLines = useRef(cart);
  const lineElements = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    const prior = previousLines.current;
    previousLines.current = cart;
    if (prior === cart) return;
    const changed = cart.filter(line => !prior.includes(line));
    const latest = changed[changed.length - 1];
    if (latest) lineElements.current.get(latest.lineId ?? latest.menuItem.id)?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [cart]);


  const [showPaymentModal,setShowPaymentModal]=useState(false);
  const [showClearConfirm,setShowClearConfirm]=useState(false);
  const [showTables,setShowTables]=useState(false);
  const [completedSale,setCompletedSale]=useState<{order:Order;event:'initial'|'settlement'}|null>(null);
  const handlePaymentSuccess=(order:Order)=>{
    setCompletedSale({order,event:pendingPaymentOrder?'settlement':'initial'});
    setShowPaymentModal(false);
  };
  const paymentTotal=pendingPaymentOrder?.total??grandTotal;
  const newSale=()=>{setCompletedSale(null);setSelectedTable(null);};
  return (
    <div className="cart-content">
      {/* 1. Order Type Selection Tabs */}
      <div className="cart-order-controls px-3 border-b border-slate-200">
        <div className="cart-order-meta flex items-center justify-between gap-2 text-sm">
          <button type="button" className="cart-clear-link" disabled={!cart.length} onClick={()=>setShowClearConfirm(true)}>Clear</button>
          <strong className="text-slate-600">{pendingPaymentOrder?.orderNumber ?? `Order #${orders.reduce((max,order)=>Math.max(max,Number(order.orderNumber.match(/(\d+)$/)?.[1])||1000),1000)+1}`}</strong>
          {orderType === 'dine_in' && <button type="button" className="secondary-action" onClick={() => setShowTables(true)}>{selectedTable ? `Table ${selectedTable.number}` : 'Select table'}</button>}
        </div>
        <div className="cart-type-tabs grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded">
          <button
            type="button"
            onClick={() => setOrderType('dine_in')}
            className={`flex items-center justify-center space-x-1.5 rounded text-xs font-bold  ${
              orderType === 'dine_in'
                ? 'bg-blue-600 text-white '
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            <span>Dine-in</span>
          </button>
          <button
            type="button"
            onClick={() => setOrderType('takeaway')}
            className={`flex items-center justify-center space-x-1.5 rounded text-xs font-bold  ${
              orderType === 'takeaway'
                ? 'bg-blue-600 text-white '
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Takeaway</span>
          </button>
        </div>

        {customerName&&<p className="mt-1 text-xs text-slate-600 truncate">Customer: {customerName}{customerPhone?' / '+customerPhone:''}</p>}
      </div>

      {/* 2. Cart Items List */}
      <div className="cart-orders px-3" role="region" aria-label="Foods in current bill" tabIndex={0}>
        {cart.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-400 py-3">
            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mb-3">
              <ShoppingBag className="w-5 h-5 text-slate-300" />
            </div>
            <p className="text-sm font-bold text-slate-600">Cart is empty</p>
            <p className="text-xs text-slate-400 text-center max-w-[200px] mt-1">
              Select dishes from the menu to start creating this order
            </p>
          </div>
        ) : (
          cart.map((item) => {
            const id = item.lineId ?? item.menuItem.id;
            return (
              <article key={id} className="cart-line" ref={(element) => {
                if (element) lineElements.current.set(id, element);
                else lineElements.current.delete(id);
              }}>
                <div className="cart-line-description">
                  <button type="button" className="cart-item-edit" aria-label={`Edit ${item.menuItem.name}`} onClick={() => onEdit(item)} title="Edit portion or kitchen instructions">
                    <span>{item.menuItem.name}</span><Edit3 size={12} aria-hidden="true" />
                  </button>
                  <p className="cart-item-unit">{item.portion && `${item.portion} / `}{formatLkr(item.menuItem.price)} each</p>
                </div>
                <div className="cart-quantity" role="group" aria-label={`Quantity for ${item.menuItem.name}`}>
                  <button type="button" className="secondary-action" aria-label="Decrease quantity" onClick={() => updateCartQuantity(id, -1)}><Minus size={16} /></button>
                  <span>{item.quantity}</span>
                  <button type="button" className="secondary-action" aria-label="Increase quantity" onClick={() => updateCartQuantity(id, 1)}><Plus size={16} /></button>
                </div>
                <strong className="cart-item-total">{formatLkr(Math.round(item.menuItem.price * 100) * item.quantity / 100)}</strong>
                <button type="button" className="cart-item-remove" aria-label={`Remove ${item.menuItem.name}`} onClick={() => removeFromCart(id)}><Trash2 size={16} /></button>
                {item.notes && <p className="cart-item-note break-words text-xs text-slate-600">{item.notes}</p>}
              </article>
            );
          })
        )}
      </div>

      <div className="simple-cart-checkout">
        <div className="simple-cart-subtotal"><span>Subtotal</span><strong>{formatLkr(pendingPaymentOrder?.subtotal??subtotal)}</strong></div>
        <div className="simple-cart-total"><strong>Total</strong><strong>{formatLkr(paymentTotal)}</strong></div>
        {pendingPaymentOrder&&<p className="text-xs text-slate-600 mb-2">Settle {pendingPaymentOrder.orderNumber}. Its kitchen tickets will not be repeated.</p>}
        <button type="button" className="primary-action checkout-button" disabled={!pendingPaymentOrder&&!cart.length} onClick={()=>setShowPaymentModal(true)}><CreditCard size={18}/>Checkout</button>
      </div>
      <TableSelectorModal isOpen={showTables} onClose={() => setShowTables(false)} onSelectTable={(table) => { setSelectedTable(table); setShowTables(false); }} />
      <ConfirmDialog
        isOpen={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        onConfirm={clearCart}
        title="Clear current bill?"
        message="All items, notes, and discount details will be removed from this bill."
        confirmText="Clear Bill"
        variant="danger"
      />

      <PaymentModal
        isOpen={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        totalAmount={paymentTotal}
        onPaymentSuccess={handlePaymentSuccess}
        pendingOrder={pendingPaymentOrder}
      />

      {completedSale&&<SaleCompleteModal key={completedSale.order.id} order={completedSale.order} event={completedSale.event} onNewSale={newSale}/>}
    </div>
  );
};

