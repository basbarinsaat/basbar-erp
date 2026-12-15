export type StatementAccount={id:string;label:string;kind:"bank"|"credit_card";owner_person_id:string|null;statement_cycle_months:1|3};
export type StatementReceipt={account_id:string;period_start:string;period_end:string;submitted_at:string};
export function statementDueStatus(account:StatementAccount,receipts:StatementReceipt[],today:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(today)||![1,3].includes(account.statement_cycle_months))throw Error("Invalid date or cycle");
 const ordered=receipts.filter(r=>r.account_id===account.id).sort((a,b)=>b.period_end.localeCompare(a.period_end));
 const latest=ordered[0]?.period_end??null;
 const day=today+"T00:00:00Z";
 const end=latest?new Date(latest+"T00:00:00Z"):null;
 const dueDate=latest?new Date(Date.UTC(end!.getUTCFullYear(),end!.getUTCMonth()+1+account.statement_cycle_months,10)):
  new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7))-1,1));
 const due=dueDate.toISOString().slice(0,10);
 return {account_id:account.id,last_period_end:latest,next_due_date:due,
  status:!latest?"missing":Date.parse(day)>Date.parse(due+"T00:00:00Z")?"overdue":"scheduled"};
}
