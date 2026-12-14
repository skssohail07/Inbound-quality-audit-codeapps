import { Office365UsersService } from '../generated'

export interface CurrentUser {
  displayName: string
  mail: string
  jobTitle: string
}

// Reads the signed-in user's profile through the Office 365 Users connector.
// Call only after the Power Apps SDK is ready (App.tsx gates this).
export async function getCurrentUser(): Promise<CurrentUser> {
  const result = await Office365UsersService.MyProfile_V2('displayName,mail,jobTitle')
  if (!result.success || !result.data) {
    throw new Error(`Could not load the signed-in user: ${result.error?.message ?? 'no data returned'}`)
  }
  return {
    displayName: result.data.displayName ?? '',
    mail: result.data.mail ?? '',
    jobTitle: result.data.jobTitle ?? '',
  }
}
