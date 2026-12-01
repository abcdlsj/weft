package weft

import (
	"encoding/json"
	"testing"
)

func TestReplaceNodesPrunesDanglingBundleMembers(t *testing.T) {
	st, err := OpenStore(t.TempDir() + "/weft.db")
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	host, err := st.CreateHost("hk-01", "")
	if err != nil {
		t.Fatal(err)
	}
	node := func(key string) Node {
		return Node{
			HostID: host.ID, Key: key, Name: key, Type: "hysteria2",
			Server: "203.0.113.1", Port: 443, Alive: true,
			Raw: json.RawMessage(`{"name":"` + key + `","type":"hysteria2","server":"203.0.113.1","port":443}`),
		}
	}
	if err := st.ReplaceNodes(host.ID, []Node{node("k1"), node("k2")}); err != nil {
		t.Fatal(err)
	}

	b, err := st.CreateBundle(Bundle{Name: "all", Slug: "all", GroupBy: "flat", GroupType: "select"})
	if err != nil {
		t.Fatal(err)
	}
	if err := st.SetMembers(b.ID, []Member{{HostID: host.ID, Key: "k1"}, {HostID: host.ID, Key: "k2"}}); err != nil {
		t.Fatal(err)
	}

	// the host rotates its inventory: k2 is gone, k3 is new
	if err := st.ReplaceNodes(host.ID, []Node{node("k1"), node("k3")}); err != nil {
		t.Fatal(err)
	}
	members, err := st.Members(b.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(members) != 1 || members[0].Key != "k1" {
		t.Fatalf("dead member k2 should be gone, got %+v", members)
	}
}
