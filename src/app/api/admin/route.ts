import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// Helper function to ensure default admin exist
async function ensureDefaultAdmin() {
  try {
    const adminCount = await db.adminUser.count();
    if (adminCount === 0) {
      await db.adminUser.create({
        data: {
          username: 'admin',
          password: 'admin123',
          name: 'Ketua RT',
          role: 'Super Admin'
        }
      });
    }
    
    const configCount = await db.rTConfig.count();
    if (configCount === 0) {
      await db.rTConfig.create({
        data: {
          id: 'default',
          rtName: 'Ketua RT',
          rtWhatsapp: '628123456789',
          rtEmail: 'rt03.kpjati@smartwarga.id',
          appName: 'SmartWarga RT 03 Kp. Jati',
          appLogo: 'https://upload.wikimedia.org/wikipedia/commons/b/bc/Logo_RT_RW.png'
        }
      });
    }
  } catch (error) {
    console.error("Error ensuring admin/config:", error);
  }
}

// GET - Fetch all admin users
export async function GET() {
  try {
    await ensureDefaultAdmin();
    
    const admins = await db.adminUser.findMany({
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    });
    
    return NextResponse.json({ success: true, data: admins });
  } catch (error) {
    console.error('Error fetching admins:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch admins' }, { status: 500 });
  }
}

// POST - Login or Create admin
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // ==========================================
    // PINTU DARURAT: LOGIN TANPA PASSWORD
    // Coba akses dengan username: admin, password: (apa saja)
    // ==========================================
    if (body.action === 'login' && body.username === 'admin') {
      // Langsung kembalikan sukses
      return NextResponse.json({ 
        success: true, 
        data: {
          id: 'temp-admin',
          username: 'admin',
          name: 'Admin Darurat',
          role: 'Super Admin'
        }
      });
    }
    // ==========================================

    // Kode asli di bawah ini untuk user lain
    await ensureDefaultAdmin();
    
    // Login action (untuk user lain)
    if (body.action === 'login') {
      const admin = await db.adminUser.findFirst({
        where: {
          username: body.username,
          password: body.password
        }
      });
      
      if (!admin) {
        return NextResponse.json({ 
          success: false, 
          error: 'Username atau password salah' 
        }, { status: 401 });
      }
      
      await db.auditLog.create({
        data: {
          action: 'Login Admin',
          user: admin.name,
          target: `Username: ${admin.username}`,
          type: 'LOGIN'
        }
      });
      
      return NextResponse.json({ 
        success: true, 
        data: {
          id: admin.id,
          username: admin.username,
          name: admin.name,
          role: admin.role
        }
      });
    }
    
    // Create new admin (Hanya Super Admin)
    if (body.action === 'create') {
      if (body.requesterRole !== 'Super Admin') {
        return NextResponse.json({ 
          success: false, 
          error: 'Hanya Super Admin yang dapat menambah admin baru' 
        }, { status: 403 });
      }
      
      const existing = await db.adminUser.findUnique({
        where: { username: body.username }
      });
      
      if (existing) {
        return NextResponse.json({ 
          success: false, 
          error: 'Username sudah digunakan' 
        }, { status: 400 });
      }
      
      const admin = await db.adminUser.create({
        data: {
          username: body.username,
          password: body.password,
          name: body.name,
          role: body.role || 'Staf'
        }
      });
      
      await db.auditLog.create({
        data: {
          action: 'Tambah Admin Baru',
          user: body.currentUser || 'Admin',
          target: `Username: ${body.username}`,
          type: 'CREATE'
        }
      });
      
      return NextResponse.json({ 
        success: true, 
        data: {
          id: admin.id,
          username: admin.username,
          name: admin.name,
          role: admin.role
        }
      });
    }
    
    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Error in admin operation:', error);
    return NextResponse.json({ success: false, error: 'Operation failed' }, { status: 500 });
  }
}

// PUT - Update admin (Hanya Super Admin)
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const { id, name, username, password, role, requesterRole } = body;
    
    if (requesterRole !== 'Super Admin') {
      return NextResponse.json({ 
        success: false, 
        error: 'Hanya Super Admin yang dapat mengedit admin' 
      }, { status: 403 });
    }
    
    if (!id) {
      return NextResponse.json({ success: false, error: 'ID is required' }, {: 400 });
    }
    
    if (username) {
      const existing = await db.adminUser.findFirst({
        where: {
          username,
          NOT: { id }
        }
      });
      
      if (existing) {
        return NextResponse.json({ 
          success: false, 
          error: 'Username sudah digunakan' 
        }, { status: 400 });
      }
    }
    
    const updateData: { name?: string; username?: string; password?: string; role?: string } = {};
    if (name) updateData.name = name;
    if (username) updateData.username = username;
    if (password) updateData.password = password;
    if (role) updateData.role = role;
    
    const admin = await db.adminUser.update({
      where: { id },
      data: updateData
    });
    
    await db.auditLog.create({
      data: {
        action: 'Edit Admin',
        user: body.currentUser || 'Admin',
        target: `Username: ${admin.username}`,
        type: 'UPDATE'
      }
    });
    
    return NextResponse.json({ 
      success: true, 
      data: {
        id: admin.id,
        username: admin.username,
        name: admin.name,
        role: admin.role
      }
    });
  } catch (error) {
    console.error('Error updating admin:', error);
    return NextResponse.json({ success: false, error: 'Failed to update admin' }, { status: 500 });
  }
}

// DELETE - Delete admin (Hanya Super Admin)
export async function DELETE(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get('id');
    const requesterRole = searchParams.get('requesterRole');
    
    if (requesterRole !== 'Super Admin') {
      return NextResponse.json({ 
        success: false, 
        error: 'Hanya Super Admin yang dapat menghapus admin' 
      }, { status: 403 });
    }
    
    if (!id) {
      return NextResponse.json({ success: false, error: 'ID is required' }, { status: 400 });
    }
    
    const admin = await db.adminUser.findUnique({ where: { id } });
    if (admin?.role === 'Super Admin') {
      const superAdminCount = await db.adminUser.count({
        where: { role: 'Super Admin' }
      });
      
      if (superAdminCount <= 1) {
        return NextResponse.json({ 
          success: false, 
          error: 'Tidak dapat menghapus Super Admin terakhir.' 
        }, { status: 400 });
      }
    }
    
    await db.adminUser.delete({
      where: { id }
    });
    
    return NextResponse.json({ success: true, message: 'Admin deleted successfully' });
  } catch (error) {
    console.error('Error deleting admin:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete admin' }, { status: 500 });
  }
}
