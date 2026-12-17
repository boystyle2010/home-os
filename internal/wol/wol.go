// Package wol sends Wake-on-LAN magic packets.
package wol

import (
	"bytes"
	"fmt"
	"net"
	"strconv"
	"strings"
)

// MagicPacket builds 6×0xFF followed by the MAC address repeated 16 times.
func MagicPacket(mac string) ([]byte, error) {
	hw, err := net.ParseMAC(strings.ReplaceAll(strings.TrimSpace(mac), "-", ":"))
	if err != nil || len(hw) != 6 {
		return nil, fmt.Errorf("invalid MAC address %q", mac)
	}
	pkt := bytes.Repeat([]byte{0xFF}, 6)
	for i := 0; i < 16; i++ {
		pkt = append(pkt, hw...)
	}
	return pkt, nil
}

// Wake broadcasts the magic packet on UDP ports 9 and 7. The container must be
// able to reach the LAN broadcast address (host network, or a bridge whose
// gateway forwards it — a directed broadcast like 192.168.1.255 usually works).
func Wake(mac, broadcast string) error {
	pkt, err := MagicPacket(mac)
	if err != nil {
		return err
	}
	if broadcast == "" {
		broadcast = "255.255.255.255"
	}
	var lastErr error
	sent := 0
	for _, port := range []int{9, 7} {
		conn, err := net.Dial("udp4", net.JoinHostPort(broadcast, strconv.Itoa(port)))
		if err != nil {
			lastErr = err
			continue
		}
		if _, err := conn.Write(pkt); err != nil {
			lastErr = err
		} else {
			sent++
		}
		conn.Close()
	}
	if sent == 0 {
		return fmt.Errorf("wake-on-lan: %w", lastErr)
	}
	return nil
}
