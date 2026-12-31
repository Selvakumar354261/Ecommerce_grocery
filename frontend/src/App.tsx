import {useEffect,useState} from 'react';
import {Link,Navigate,Route,Routes,useLocation} from 'react-router-dom';
import {Alert,AppBar,Box,Button,CircularProgress,Container,Snackbar,Toolbar} from '@mui/material';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api,post,setCsrf} from './lib/api';
import {AppContext,useApp} from './lib/context';
import type {CartLine,Product,User} from './lib/types';
import {Checkout,CustomerOrders} from './store/CheckoutAndOrders';
import {Shop} from './store/Shop';
import {ProductPage} from './store/ProductPage';
import {StoreHeader} from './store/StoreHeader';
import {useHeaderHeight} from './lib/useHeaderHeight';
import {Operations} from './workspace/Operations';
import {Login,StaffLogin} from './login/Login';
import {FestivalPage} from './festive/Festive';
import {useCustomerCart} from './store/useCustomerCart';

/** Staff header. Customers get StoreHeader. */
function Header(){
 const headerRef=useHeaderHeight();
 const {user,signOut}=useApp();
 const {pathname}=useLocation();
 return <AppBar ref={headerRef} position="sticky" color="inherit" elevation={0} className="topbar"><Container maxWidth="xl"><Toolbar disableGutters sx={{gap:2,minHeight:76}}>
  <Link to={pathname.startsWith('/workspace')?'/workspace':'/portal/login'} className="brand" aria-label={pathname.startsWith('/workspace')?'Workspace home':'Staff sign in'}><img src="/chinnu-logo-transparent.png" alt="CHINNU" className="brand-logo"/></Link>
  <Box sx={{flex:1,minWidth:0}}>{pathname.startsWith('/workspace')&&<Box id="workspace-header-slot"/>}</Box>
  {user&&pathname!=='/portal/login'&&<Box className="header-actions">
  <Button component={Link} to="/workspace">Workspace</Button>
  <Button onClick={()=>void signOut()}>Sign out</Button>
  </Box>}
 </Toolbar></Container></AppBar>
}

export default function App(){
 const [user,setUser]=useState<User|null>(null),[authLoading,setLoading]=useState(true),[message,setMessage]=useState('');
 const {cart,setCart,add,error:cartError,reload:reloadCart}=useCustomerCart(user,authLoading,setMessage);
 const qc=useQueryClient();const {pathname}=useLocation();
 const catalogue=useQuery({queryKey:['catalogue'],queryFn:()=>api<Product[]>('/catalogue')});
 async function refreshAuth(){try{const r=await api<{user:User|null;csrf:string}>('/auth/session');setUser(r.user);setCsrf(r.csrf)}catch{setUser(null);setCsrf('')}finally{setLoading(false)}}
 useEffect(()=>{void refreshAuth()},[]);
 async function signOut(){try{await post('/auth/logout');setUser(null);setCsrf('');qc.clear()}catch(err){setMessage((err as Error).message)}}
 return <AppContext.Provider value={{user,authLoading,refreshAuth,signOut,cart,setCart,add,catalogue:catalogue.data||[],notify:setMessage}}>{/^\/(workspace|portal)(\/|$)/.test(pathname)?<Header/>:<StoreHeader/>}
 {cartError&&<Container sx={{pt:2}}><Alert severity="warning" action={<Button onClick={reloadCart}>Retry</Button>}>{cartError}</Alert></Container>}
 {catalogue.isError&&<Container sx={{pt:2}}><Alert severity="error" action={<Button onClick={()=>void catalogue.refetch()}>Retry</Button>}>The catalogue could not load. Check that the backend is running.</Alert></Container>}
 <Routes>
  {/* Public entry point is always the customer storefront, regardless of session role. */}
  <Route path="/" element={<Shop loading={catalogue.isPending}/>}/>
  <Route path="/product/:id" element={<ProductPage loading={catalogue.isPending}/>}/>
  <Route path="/login" element={<Login/>}/>
  {/* The shop never links here. Signing out of the workspace, or opening it signed out, leads here. */}
  <Route path="/portal/login" element={<StaffLogin/>}/>
  <Route path="/checkout" element={<Checkout/>}/>
  <Route path="/orders" element={authLoading?<Loading/>:user?.permissions.includes('orders.self')?<CustomerOrders/>:<Navigate to="/login" replace state={{returnTo:'/orders'}}/>}/>
  <Route path="/workspace/*" element={authLoading?<Loading/>:user?.permissions.includes('workspace')?<Operations/>:<Navigate to={user?'/':'/portal/login'} replace/>}/>
  <Route path="*" element={<Navigate to="/" replace/>}/>
 </Routes>
 {!/^\/(workspace|portal)(\/|$)/.test(pathname)&&<FestivalPage/>}
 <Snackbar open={!!message} autoHideDuration={4500} onClose={()=>setMessage('')} message={message}/>
 </AppContext.Provider>
}
export function Loading(){return <Box sx={{display:'flex',justifyContent:'center',py:8}}><CircularProgress aria-label="Loading"/></Box>}

