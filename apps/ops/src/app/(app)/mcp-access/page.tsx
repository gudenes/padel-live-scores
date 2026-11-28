import {auth} from '@/lib/auth'
import {redirect} from 'next/navigation'
import McpAccess from './McpAccess'
export default async function Page(){
 if(!(await auth())?.user?.isOperator)redirect('/not-authorized')
 return <McpAccess/>
}
