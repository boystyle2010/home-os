package system

import "testing"

func TestParseNetDev(t *testing.T) {
	data := `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 1000      10    0    0    0     0          0         0     1000      10    0    0    0     0       0          0
  eth0: 5000      50    0    0    0     0          0         0     7000      70    0    0    0     0       0          0
docker0: 900       9    0    0    0     0          0         0      900       9    0    0    0     0       0          0
vethab12: 300      3    0    0    0     0          0         0      300       3    0    0    0     0       0          0
 wlan0: 100       1    0    0    0     0          0         0      200       2    0    0    0     0       0          0
`
	rx, tx, names := ParseNetDev(data)
	if rx != 5100 || tx != 7200 || len(names) != 2 || names[0] != "eth0" || names[1] != "wlan0" {
		t.Fatalf("got rx=%d tx=%d names=%v", rx, tx, names)
	}
}
