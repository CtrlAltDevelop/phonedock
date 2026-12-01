import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:multicast_dns/multicast_dns.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:webview_flutter/webview_flutter.dart';

void main() => runApp(const PhoneDockApp());

class PhoneDockApp extends StatelessWidget {
  const PhoneDockApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'PhoneDock',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF4F8CFF),
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: const Color(0xFF0E1116),
        useMaterial3: true,
      ),
      home: const HomePage(),
    );
  }
}

/// A paired agent we can connect to.
class Pairing {
  Pairing({required this.host, required this.port, required this.id, required this.token});

  final String host;
  final int port;
  final String id;
  final String token;

  String get panelUrl =>
      'http://$host:$port/panel/?device=${Uri.encodeComponent(id)}&token=${Uri.encodeComponent(token)}';

  Map<String, dynamic> toJson() => {'host': host, 'port': port, 'id': id, 'token': token};

  static Pairing? fromJson(String? s) {
    if (s == null) return null;
    final m = jsonDecode(s) as Map<String, dynamic>;
    return Pairing(host: m['host'], port: m['port'], id: m['id'], token: m['token']);
  }
}

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  Pairing? _pairing;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      _pairing = Pairing.fromJson(prefs.getString('pairing'));
      _loading = false;
    });
  }

  Future<void> _save(Pairing p) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('pairing', jsonEncode(p.toJson()));
    setState(() => _pairing = p);
  }

  Future<void> _forget() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('pairing');
    setState(() => _pairing = null);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    final pairing = _pairing;
    if (pairing != null) {
      return PanelPage(pairing: pairing, onForget: _forget);
    }
    return DiscoveryPage(onPaired: _save);
  }
}

/// Full-screen WebView that renders the panel served by the agent.
class PanelPage extends StatefulWidget {
  const PanelPage({super.key, required this.pairing, required this.onForget});

  final Pairing pairing;
  final VoidCallback onForget;

  @override
  State<PanelPage> createState() => _PanelPageState();
}

class _PanelPageState extends State<PanelPage> {
  late final WebViewController _controller;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF0E1116))
      ..loadRequest(Uri.parse(widget.pairing.panelUrl));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Stack(
          children: [
            WebViewWidget(controller: _controller),
            Positioned(
              top: 4,
              right: 4,
              child: _MenuButton(
                onReload: () => _controller.reload(),
                onForget: widget.onForget,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MenuButton extends StatelessWidget {
  const _MenuButton({required this.onReload, required this.onForget});

  final VoidCallback onReload;
  final VoidCallback onForget;

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: 0.35,
      child: PopupMenuButton<String>(
        icon: const Icon(Icons.more_vert, size: 20),
        onSelected: (v) {
          if (v == 'reload') onReload();
          if (v == 'forget') onForget();
        },
        itemBuilder: (_) => const [
          PopupMenuItem(value: 'reload', child: Text('Reload')),
          PopupMenuItem(value: 'forget', child: Text('Disconnect / re-pair')),
        ],
      ),
    );
  }
}

/// Discovers agents via mDNS and lets the user pair, or enter an address.
class DiscoveryPage extends StatefulWidget {
  const DiscoveryPage({super.key, required this.onPaired});

  final void Function(Pairing) onPaired;

  @override
  State<DiscoveryPage> createState() => _DiscoveryPageState();
}

class _ServerEntry {
  _ServerEntry(this.name, this.host, this.port);
  final String name;
  final String host;
  final int port;
}

class _DiscoveryPageState extends State<DiscoveryPage> {
  final List<_ServerEntry> _servers = [];
  bool _scanning = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _scan();
  }

  Future<void> _scan() async {
    setState(() {
      _scanning = true;
      _servers.clear();
      _error = null;
    });
    final client = MDnsClient();
    try {
      await client.start();
      const service = '_phonedock._tcp.local';
      await for (final ptr in client.lookup<PtrResourceRecord>(
        ResourceRecordQuery.serverPointer(service),
      )) {
        await for (final srv in client.lookup<SrvResourceRecord>(
          ResourceRecordQuery.service(ptr.domainName),
        )) {
          await for (final ip in client.lookup<IPAddressResourceRecord>(
            ResourceRecordQuery.addressIPv4(srv.target),
          )) {
            final entry = _ServerEntry(
              srv.target.replaceAll('.local', ''),
              ip.address.address,
              srv.port,
            );
            if (!_servers.any((e) => e.host == entry.host && e.port == entry.port)) {
              setState(() => _servers.add(entry));
            }
          }
        }
      }
    } catch (e) {
      setState(() => _error = 'Discovery failed: $e');
    } finally {
      client.stop();
      if (mounted) setState(() => _scanning = false);
    }
  }

  Future<void> _pair(String host, int port) async {
    final media = MediaQuery.of(context);
    final size = media.size;
    final dpr = media.devicePixelRatio;
    final metrics = {
      'w': (size.width * dpr).round(),
      'h': (size.height * dpr).round(),
      'dpr': dpr,
      'orientation': size.width >= size.height ? 'landscape' : 'portrait',
    };
    try {
      final resp = await http
          .post(
            Uri.parse('http://$host:$port/api/pair'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({'name': _deviceName(), 'metrics': metrics}),
          )
          .timeout(const Duration(seconds: 8));
      if (resp.statusCode != 200) {
        _showError('Pairing failed (${resp.statusCode})');
        return;
      }
      final m = jsonDecode(resp.body) as Map<String, dynamic>;
      widget.onPaired(Pairing(host: host, port: port, id: m['id'], token: m['token']));
    } catch (e) {
      _showError('Could not reach $host:$port');
    }
  }

  String _deviceName() {
    final s = MediaQuery.of(context).size;
    final kind = s.shortestSide >= 600 ? 'Tablet' : 'Phone';
    return 'PhoneDock $kind';
  }

  void _showError(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _manualEntry() async {
    final controller = TextEditingController(text: '192.168.1.10:8766');
    final value = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Connect by address'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(hintText: 'host:port'),
          keyboardType: TextInputType.url,
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, controller.text), child: const Text('Connect')),
        ],
      ),
    );
    if (value == null) return;
    final parts = value.trim().split(':');
    final host = parts[0];
    final port = parts.length > 1 ? int.tryParse(parts[1]) ?? 8766 : 8766;
    await _pair(host, port);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('PhoneDock'),
        actions: [
          IconButton(
            icon: _scanning
                ? const SizedBox(
                    width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.refresh),
            onPressed: _scanning ? null : _scan,
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text('Nearby computers', style: TextStyle(fontSize: 13, color: Colors.white54)),
          const SizedBox(height: 8),
          if (_servers.isEmpty && !_scanning)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 24),
              child: Text('No agents found on this Wi-Fi.\nStart the PhoneDock agent on your computer.',
                  style: TextStyle(color: Colors.white38)),
            ),
          ..._servers.map((s) => Card(
                child: ListTile(
                  leading: const Icon(Icons.computer),
                  title: Text(s.name),
                  subtitle: Text('${s.host}:${s.port}'),
                  trailing: const Icon(Icons.link),
                  onTap: () => _pair(s.host, s.port),
                ),
              )),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(_error!, style: const TextStyle(color: Colors.redAccent)),
            ),
          const SizedBox(height: 24),
          OutlinedButton.icon(
            onPressed: _manualEntry,
            icon: const Icon(Icons.keyboard),
            label: const Text('Connect by address'),
          ),
        ],
      ),
    );
  }
}
