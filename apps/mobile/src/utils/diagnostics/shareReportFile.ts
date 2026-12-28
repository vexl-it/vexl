import {Directory, File} from 'expo-file-system'
import {shareAsync} from 'expo-sharing'
import {Platform} from 'react-native'
import {deleteIfExists, getDiagnosticExportsDirectory} from '../fsDirectories'

export async function shareReportFile(json: string): Promise<void> {
  const root = getDiagnosticExportsDirectory()
  deleteIfExists(root)
  // Never reuse a URI that an earlier share target might still have access to.
  const folder = new Directory(root, String(Date.now()))
  folder.create({intermediates: true})
  const file = new File(folder, 'vexl-report.json')
  try {
    await file.write(json)
    await shareAsync(file.uri, {
      mimeType: 'application/json',
      UTI: 'public.json',
    })
  } catch (error) {
    deleteIfExists(folder)
    throw error
  }
  // Android targets can open the URI in the background until the next export or logout.
  if (Platform.OS === 'ios') deleteIfExists(folder)
}
