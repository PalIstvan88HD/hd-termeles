// Deterministic calendar fixture: never loads public holidays or legal sources over the network.
import {baseCalendar} from '../../lib/work-calendar';
import {weekDays} from '../../lib/model';
export async function loadWorkCalendar(year:number){return baseCalendar(year)}
export async function calendarsForWeek(_state:unknown,week:string){return Object.fromEntries([...new Set(weekDays(week).map(day=>Number(day.slice(0,4))))].map(year=>[String(year),baseCalendar(year)]))}
