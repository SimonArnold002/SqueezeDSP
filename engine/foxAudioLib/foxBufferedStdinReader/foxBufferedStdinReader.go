package foxBufferedStdinReader

import (
	"os"
)

func IsStdinPipe() bool {
	stat, _ := os.Stdin.Stat()
	return (stat.Mode() & os.ModeCharDevice) == 0
}
