import { memo } from 'react';
import { Plus, Utensils } from 'lucide-react';
import { MenuItem } from '../../types/pos';
import { getPortions } from '../../utils/portions';
import { formatLkr } from '../../utils/billing';

export const FoodCard = memo(function FoodCard({item,onSelect,quantityInCart=0}:{item:MenuItem;onSelect:(item:MenuItem)=>void;quantityInCart?:number}) {
  const prices = getPortions(item).map(portion => portion.price);
  const startingPrice = Math.min(...prices);
  return <button type="button" className="product-tile" disabled={!item.isAvailable} onClick={() => onSelect(item)}>
    <span className="product-image" aria-hidden="true">
      <Utensils size={24}/>
      {item.image && <img src={item.image} alt="" loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }}/>}
    </span>
    {quantityInCart>0&&<span className="product-cart-quantity" aria-label={quantityInCart+" in current bill"}>x{quantityInCart}</span>}
    <span className="product-body">
      <strong>{item.name}</strong>
      <span className="product-price">{prices.some(price => price !== startingPrice) ? 'From ' : ''}{formatLkr(startingPrice)}</span>
      {!item.isAvailable && <span className="text-xs text-rose-700">Unavailable</span>}
      {item.isAvailable && <span className="product-add" aria-hidden="true"><Plus size={17}/></span>}
    </span>
  </button>;
});
