import {Contact} from 'expo-contacts'
import {type NonUniqueContactId} from './domain'

export async function getContactImageUri(
  contactId: NonUniqueContactId
): Promise<string | null> {
  return await new Contact(contactId).getThumbnail()
}
