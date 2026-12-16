// Node 22.13 can finalize a StatementSync while its native iterator is
// still being consumed. Keep the statement alive only for the lifetime of
// the iterator, including early exits, without buffering the result set.
const owners=new WeakMap();
export function sqliteRows(statement,...parameters){
 const iterator=statement.iterate(...parameters);
 owners.set(iterator,statement);
 return iterator;
}
