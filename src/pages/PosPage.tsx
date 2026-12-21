import { CashierToolbar } from '../components/pos/CashierToolbar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, Search, ShoppingCart, Utensils, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { FoodCard } from '../components/pos/FoodCard';
import { CartPanel } from '../components/pos/CartPanel';
import { PortionModal } from '../components/pos/PortionModal';
import { CartItem, MenuItem } from '../types/pos';
import { usePreferences } from '../utils/preferences';
import { formatLkr } from '../utils/billing';

export function PosPage() {
  const { menuItems, categories, addToCart, replaceCartLine, cart, grandTotal, pendingPaymentOrder } = usePos();
  const preferences = usePreferences();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [selection, setSelection] = useState<{ item: MenuItem; line?: CartItem } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const cartHeading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const cartTrigger = useRef<HTMLButtonElement>(null);
  const cartClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (cartOpen) cartClose.current?.focus();
  }, [cartOpen]);
  useEffect(()=>{
    const shortcut=(event:KeyboardEvent)=>{
      if(document.querySelector('[role="dialog"]'))return;
      if(event.key==='F2'||((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k')){
        event.preventDefault();searchInput.current?.focus();searchInput.current?.select();
      }
    };
    window.addEventListener('keydown',shortcut);
    return()=>window.removeEventListener('keydown',shortcut);
  },[]);
  const cartQuantities=useMemo(()=>{
    const quantities=new Map<string,number>();
    for(const line of cart)quantities.set(line.menuItem.id,(quantities.get(line.menuItem.id)||0)+line.quantity);
    return quantities;
  },[cart]);
  const enabledCategories = useMemo(() => categories.filter(category => category.isEnabled), [categories]);
  const enabledCategoryIds = useMemo(() => new Set(enabledCategories.map(category => category.id)), [enabledCategories]);
  const effectiveCategory = enabledCategories.some((category) => category.id === selectedCategory) ? selectedCategory : 'all';
  const query = searchQuery.trim().toLowerCase();
  const visible = useMemo(() => menuItems.filter((item) => !item.isHidden &&
    enabledCategoryIds.has(item.categoryId) &&
    (effectiveCategory === 'all' || item.categoryId === effectiveCategory) &&
    `${item.name} ${item.description} ${item.id}`.toLowerCase().includes(query)), [menuItems, enabledCategoryIds, effectiveCategory, query]);
  const count = cart.reduce((sum, line) => sum + line.quantity, 0);

  const selectProduct = useCallback((item: MenuItem) => setSelection({item}), []);

  function add(item: MenuItem, quantity: number, notes: string, portion: string) {
    addToCart(item, quantity, notes, portion);
    setAnnouncement('Added ' + quantity + ' ' + item.name);
  }

  const orderPanel = (
    <section className="pos-cart surface" data-open={cartOpen} aria-label="Current order" onKeyDown={(event) => { if (event.key === 'Escape' && cartOpen) { setCartOpen(false); cartTrigger.current?.focus(); } }}>
      <div className="cart-heading">
        <ShoppingCart size={20} />
        <h1 ref={cartHeading}>Current order</h1>
        <span className="order-count">{count} {count === 1 ? 'item' : 'items'}</span>
        <button type="button" ref={cartClose} className="mobile-cart-close" aria-label="Close order" onClick={() => { setCartOpen(false); cartTrigger.current?.focus(); }}><X size={20} /></button>
      </div>
      <CartPanel onEdit={(line) => {
        const product = menuItems.find((item) => item.id === line.menuItem.id);
        if (product?.isAvailable) setSelection({ item: product, line });
      }} />
    </section>
  );

  return (
    <div className="pos-station">
    <CashierToolbar onNewBill={()=>{setSearchQuery("");setSelectedCategory("all");searchInput.current?.focus()}}/>
    <div className="pos-workspace" data-cart-right={!preferences.cartLeft}>
      {preferences.cartLeft && orderPanel}
      <section className="pos-menu surface" aria-labelledby="pos-menu-heading">
        <div className="menu-toolbar">
          <div className="menu-title">
            <div><h2 id="pos-menu-heading">Menu</h2><p>{visible.length} {visible.length === 1 ? 'item' : 'items'}</p></div>
            <div className="menu-search">
              <Search size={19} />
              <input ref={searchInput} type="search" placeholder="Search menu or item code (F2)" aria-label="Search menu" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />
            </div>
          </div>
          <div className="menu-categories" aria-label="Menu categories">
            <button type="button" aria-pressed={effectiveCategory === 'all'} onClick={() => setSelectedCategory('all')}><LayoutGrid size={16} /> All items</button>
            {enabledCategories.map((category) => <button type="button" key={category.id} aria-pressed={effectiveCategory === category.id} onClick={() => setSelectedCategory(category.id)}>{category.name}</button>)}
          </div>
        </div>
        <div className="menu-scroll">
          {visible.length ? <div className="product-grid">{visible.map((item) => (
            <FoodCard key={item.id} item={item} onSelect={selectProduct} quantityInCart={cartQuantities.get(item.id)||0} />
          ))}</div> : <div className="menu-empty"><Utensils size={26} /><strong>No matching items</strong><button type="button" className="secondary-action" onClick={() => { setSearchQuery(''); setSelectedCategory('all'); }}>Reset filters</button></div>}
        </div>
      </section>
      {!preferences.cartLeft && orderPanel}
      <button type="button" ref={cartTrigger} className="mobile-cart-trigger primary-action" aria-expanded={cartOpen} onClick={() => setCartOpen(true)}>
        <ShoppingCart size={19} /> {pendingPaymentOrder ? 'Pending payment' : `View order (${count})`} <strong>{formatLkr(pendingPaymentOrder?.total ?? grandTotal)}</strong>
      </button>
      <p className="sr-only" role="status">{announcement}</p>
      {selection && <PortionModal item={selection.item} line={selection.line} onClose={() => setSelection(null)} onConfirm={(quantity, notes, portion) => {
        const { item, line } = selection;
        if (line) replaceCartLine(line.lineId ?? line.menuItem.id, item, quantity, notes, portion);
        else add(item, quantity, notes, portion);
        setSelection(null);
      }} />}
    </div>
    </div>
  );
}
