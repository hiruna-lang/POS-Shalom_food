export type CalculatorOperator = '+' | '-' | '*' | '/';
export type CalculatorState = {
 display:string; accumulator:number|null; operator:CalculatorOperator|null; waiting:boolean;
 lastOperator:CalculatorOperator|null; lastOperand:number|null; error:string|null;
};
export const emptyCalculator:CalculatorState={display:'0',accumulator:null,operator:null,waiting:false,lastOperator:null,lastOperand:null,error:null};
function calculate(left:number,right:number,operator:CalculatorOperator) {
 if(operator==='/'&&right===0)throw new Error('Cannot divide by zero');
 const value=operator==='+'?left+right:operator==='-'?left-right:operator==='*'?left*right:left/right;
 if(!Number.isFinite(value))throw new Error('Result is too large');
 return Number(value.toPrecision(12));
}
function formatted(value:number){return Number(value.toPrecision(12)).toString();}
export function calculatorKey(current:CalculatorState,key:string):CalculatorState {
 if(key==='C')return {...emptyCalculator};
 const state=current.error?{...emptyCalculator}:current;
 if(/^\d$/.test(key)){
  const replace=state.waiting||state.display==='0';
  if(!replace&&state.display.replace(/[-.]/g,'').length>=16)return state;
  return {...state,display:replace?key:state.display+key,waiting:false,lastOperator:null,lastOperand:null};
 }
 if(key==='.'){
  if(state.waiting)return {...state,display:'0.',waiting:false,lastOperator:null,lastOperand:null};
  return state.display.includes('.')||state.display.includes('e')?state:{...state,display:state.display+'.'};
 }
 if(key==='Backspace'){
  if(state.waiting)return state;
  const display=state.display.slice(0,-1);
  return {...state,display:display&&display!=='-'?display:'0'};
 }
 if(key==='\u00b1')return {...state,display:formatted(-Number(state.display)),lastOperator:null,lastOperand:null};
 if(key==='%'){
  const value=(state.operator==='+'||state.operator==='-')&&state.accumulator!==null?state.accumulator*Number(state.display)/100:Number(state.display)/100;
  return {...state,display:formatted(value),waiting:false,lastOperator:null,lastOperand:null};
 }
 const operator=key==='\u00d7'?'*':key==='\u00f7'?'/':key;
 try{
  if(['+','-','*','/'].includes(operator)){
   if(state.operator&&state.waiting)return {...state,operator:operator as CalculatorOperator};
   const value=state.operator&&state.accumulator!==null?calculate(state.accumulator,Number(state.display),state.operator):Number(state.display);
   return {...state,display:formatted(value),accumulator:value,operator:operator as CalculatorOperator,waiting:true,lastOperator:null,lastOperand:null};
  }
  if(key==='='){
   if(state.operator&&state.accumulator!==null){
    const operand=Number(state.display),value=calculate(state.accumulator,operand,state.operator);
    return {...state,display:formatted(value),accumulator:null,operator:null,waiting:true,lastOperator:state.operator,lastOperand:operand};
   }
   if(state.lastOperator&&state.lastOperand!==null)return {...state,display:formatted(calculate(Number(state.display),state.lastOperand,state.lastOperator)),waiting:true};
  }
  return state;
 }catch(error){return {...emptyCalculator,display:'Error',error:error instanceof Error?error.message:'Calculation failed'};}
}
