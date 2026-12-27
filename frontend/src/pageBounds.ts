export function pageBounds(page:number,size:number,total:number){
  const count=Math.max(0,Math.floor(total));
  const rowsPerPage=Math.max(1,Math.floor(size));
  const pages=Math.max(1,Math.ceil(count/rowsPerPage));
  const current=Math.min(Math.max(1,Math.floor(page)),pages);
  return {page:current,pages,from:count?(current-1)*rowsPerPage+1:0,to:Math.min(current*rowsPerPage,count)};
}
