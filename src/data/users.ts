import { Office365UsersService } from '../generated'
import { unwrap } from './dataverse'

export interface Person {
  name: string
  email: string
  jobTitle: string
}

// People search for pickers (Office 365 Users connector). Only accounts with an email.
export async function searchPeople(term: string, top = 8): Promise<Person[]> {
  const query = term.trim()
  if (query.length < 2) return []
  const users = unwrap(await Office365UsersService.SearchUser(query, top), 'search people')
  return (users ?? [])
    .filter((u) => u.Mail && u.AccountEnabled !== false)
    .map((u) => ({ name: u.DisplayName ?? u.Mail ?? '', email: u.Mail ?? '', jobTitle: u.JobTitle ?? '' }))
}
