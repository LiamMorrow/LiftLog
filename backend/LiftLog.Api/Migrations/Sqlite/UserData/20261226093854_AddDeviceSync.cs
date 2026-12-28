using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LiftLog.Api.Migrations.Sqlite.UserData
{
    /// <inheritdoc />
    public partial class AddDeviceSync : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "device_sync_devices",
                columns: table => new
                {
                    id = table.Column<string>(type: "TEXT", nullable: false),
                    hashed_secret = table.Column<string>(type: "TEXT", nullable: false),
                    hashed_inbox_token = table.Column<string>(type: "TEXT", nullable: false),
                    created_at = table.Column<long>(type: "INTEGER", nullable: false),
                    last_connected = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_device_sync_devices", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "device_sync_inbox_messages",
                columns: table => new
                {
                    id = table.Column<long>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    device_id = table.Column<string>(type: "TEXT", nullable: false),
                    replace_key = table.Column<string>(type: "TEXT", maxLength: 40, nullable: true),
                    encrypted_message = table.Column<byte[]>(type: "BLOB", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_device_sync_inbox_messages", x => x.id);
                    table.ForeignKey(
                        name: "fk_device_sync_inbox_messages_device_sync_devices_device_id",
                        column: x => x.device_id,
                        principalTable: "device_sync_devices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_device_sync_devices_last_connected",
                table: "device_sync_devices",
                column: "last_connected");

            migrationBuilder.CreateIndex(
                name: "ix_device_sync_inbox_messages_device_id_replace_key",
                table: "device_sync_inbox_messages",
                columns: new[] { "device_id", "replace_key" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "device_sync_inbox_messages");

            migrationBuilder.DropTable(
                name: "device_sync_devices");
        }
    }
}
