import {
  Body1,
  Button,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
  DrawerHeaderTitle,
  OverlayDrawer,
  makeStyles,
} from '@fluentui/react-components'

const useStyles = makeStyles({
  close: { minHeight: '48px', minWidth: '120px' },
})

interface DefectPanelProps {
  open: boolean
  itemText: string
  onClose: () => void
}

// PLACEHOLDER: the real defect form (type, severity, quantity, comment, photo) comes next.
export default function DefectPanel({ open, itemText, onClose }: DefectPanelProps) {
  const styles = useStyles()
  return (
    <OverlayDrawer open={open} position="end" size="medium" onOpenChange={(_, d) => !d.open && onClose()}>
      <DrawerHeader>
        <DrawerHeaderTitle>Defect: {itemText}</DrawerHeaderTitle>
      </DrawerHeader>
      <DrawerBody>
        <Body1>Defect details coming next.</Body1>
      </DrawerBody>
      <DrawerFooter>
        <Button appearance="primary" size="large" className={styles.close} onClick={onClose}>
          Close
        </Button>
      </DrawerFooter>
    </OverlayDrawer>
  )
}
