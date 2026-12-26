package id.kasirku.app;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.OutputStream;
import java.util.UUID;

@CapacitorPlugin(name = "Printer", permissions = @Permission(alias = "bt", strings = { Manifest.permission.BLUETOOTH_CONNECT }))
public class PrinterPlugin extends Plugin {
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private boolean allowed(PluginCall call) {
        if (Build.VERSION.SDK_INT < 31 || getPermissionState("bt") == PermissionState.GRANTED) return true;
        requestPermissionForAlias("bt", call, "afterPermission");
        return false;
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("bt") != PermissionState.GRANTED) call.reject("Izin Bluetooth ditolak");
        else if ("list".equals(call.getMethodName())) list(call);
        else print(call);
    }

    @PluginMethod
    public void list(PluginCall call) {
        if (!allowed(call)) return;
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        JSArray devices = new JSArray();
        if (adapter != null) for (BluetoothDevice d : adapter.getBondedDevices()) {
            devices.put(new JSObject().put("name", d.getName()).put("address", d.getAddress()));
        }
        call.resolve(new JSObject().put("devices", devices));
    }

    @PluginMethod
    public void print(PluginCall call) {
        if (!allowed(call)) return;
        new Thread(() -> {
            try (BluetoothSocket socket = BluetoothAdapter.getDefaultAdapter()
                    .getRemoteDevice(call.getString("address")).createRfcommSocketToServiceRecord(SPP)) {
                socket.connect();
                OutputStream out = socket.getOutputStream();
                out.write(Base64.decode(call.getString("data"), Base64.DEFAULT));
                out.flush();
                Thread.sleep(600); // beri waktu printer sebelum koneksi ditutup
                call.resolve();
            } catch (Exception e) {
                call.reject("Printer tidak tersambung: " + e.getMessage());
            }
        }).start();
    }
}
